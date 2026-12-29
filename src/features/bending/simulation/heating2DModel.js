/**
 * Нестационарный нагрев и остывание листа пластика (ПВХ) в станке: неявная конечно-разностная
 * схема в сечении «толщина × ширина» (2D) или только по толщине (simulation.oneDimensional = true).
 *
 * Сетки подбираются под допустимые ошибки (accuracyMode: gridErrorXK, gridErrorYK, timeToleranceK, К):
 *  - по толщине X — 1D-расчётами оси; у нагрева и паузы свои сетки (перестройка в конце нагрева);
 *  - по ширине Y — число интервалов зоны нагрева, грубыми 2D-расчётами; ширина области растёт по ходу
 *    расчёта, пока до края доходит боковое тепло (внешние столбцы заранее считаются как 1D);
 *  - шаг по времени — по допуску в моменты использования результата (конец нагрева, гибка).
 * Ошибка расчёта — уравнение переноса ошибки (части X, Y, T, со знаком). В итоговом расчёте она вычитается
 * из результата; errorBoundC — оценка остатка (остатки частей в выходной точке, сложенные как независимые
 * погрешности, + остаток итераций Пикара).
 *
 * temperatureProfile: координаты по ширине общие; у 'heating' (конец нагрева) и 'pause' (момент гибки)
 * свои координаты по толщине.
 */
import { formatTime } from "../../../shared/i18n/duration";
import { coldestPoint, lagrangeStencil, lagrangeWeights } from "./thicknessProfile";

// ===========================================================================
// 1. КОНСТАНТЫ И ПАРАМЕТРЫ КОНФИГУРАЦИИ
// ===========================================================================

// Допуски по режимам точности — единственное, чем они отличаются; одинаковы для всех целей нагрева.
// temperatureK — допустимая ошибка температуры (К) в выходных точках (ось и граница зоны гибки): части — сетка по
// толщине, по ширине, шаг по времени — складываются как независимые (combinedError). Модель сама делит её между частями так, чтобы
// нагрузка была наименьшей (planErrorBudget).
// heatingTimeS — допустимая ошибка времени нагрева (с), если оно не задано. Шаг таймера станка — 1 с,
// точность — половина шага
export const ACCURACY_TOLERANCES = {
    fast: { temperatureK: 0.5, heatingTimeS: 1 },
    optimal: { temperatureK: 0.15, heatingTimeS: 0.5 },
    accurate: { temperatureK: 0.075, heatingTimeS: 0.25 }
};
export const ACCURACY_MODES = Object.keys(ACCURACY_TOLERANCES);
// Предупреждение о чувствительности: время нагрева сдвигается больше чем на столько секунд на 1 K
// ошибки температуры (нагрев близок к равновесию с ТЭНами — малая скорость нагрева в конце)
export const HEATING_TIME_SENSITIVITY_WARNING_S_PER_K = 10;
// Допуск времени нагрева → допуск температуры: ΔT = Δt·Ṫ (Ṫ — скорость нагрева величины, которой задана цель).
// Близко к равновесию с ТЭНами скорость стремится к нулю, а время теряет смысл (о нём предупреждение): там
// допуск перестаёт ужесточаться
const heatingTimeLimitK = (toleranceS, rateKps) => toleranceS * Math.max(rateKps, 1 / HEATING_TIME_SENSITIVITY_WARNING_S_PER_K);

// Геометрия и физика процесса
const SIGMA = 5.670374419e-8;

// Ограничения сетки и памяти
const MAX_NODES_X = 300;
const MAX_NODES_Y = 500;
const MAX_BAND_MATRIX_ELEMENTS = 15000000;
const MIN_GEOMETRIC_STEP_MM = 0.000001;
const MIN_GRID_NODES_X = 5;
// Сетка по ширине Y строится без заданной ширины области:
//  - зона нагрева [0, Z] (Z — конец перехода горячего воздуха проёма, из геометрии короба):
//    число интервалов подбирается под допустимую ошибку (autoZoneIntervalsY), над проёмом шаг постоянный;
//  - дальше края проёма шаг растёт — по влиянию столбца на результат (gridDensityY);
//  - за зоной — внешние столбцы. Когда крайний 2D-столбец заметно отличается от своего
//    1D-двойника (того же места листа без боковой теплопроводности — боковое тепло дошло до края),
//    в 2D добавляются следующие столбцы. Их температура — из их 1D-истории от начала расчёта.
const MIN_ZONE_INTERVALS_Y = 4;
// Наименьшее число интервалов зоны у итогового расчёта. При 4–6 интервалах шаг — как сама щель, край проёма
// сеткой не разрешён, и её оценка ошибки по ширине неверна даже по знаку (2 мм: факт +0,9 с, оценка −0,3 с);
// с 8 оценка верна. Пробные расчёты, где нужны только ошибки по толщине и времени, — от MIN_ZONE_INTERVALS_Y
const MIN_RESULT_ZONE_INTERVALS_Y = 8;
// Тонкий лист греется быстро, и тепло успевает уйти вбок лишь на L = √(a·t): масштаб температуры по
// ширине меньше, и 8 интервалов мало. Оценка ошибки по ширине строится по кубической реконструкции через
// 4 узла; её собственная ошибка 3/128·h⁴·T⁗ против оцениваемого члена h²/24·T″ — доля 9/16·(h/L)².
// Допускается доля RECONSTRUCTION_ERROR_SHARE, отсюда наибольший шаг h = 4/3·√доли·L (⅔·L)
const RECONSTRUCTION_ERROR_SHARE = 0.25;
// Подбор сетки по ширине — 2D-расчётами с наименьшим числом интервалов по толщине, при котором ошибка
// по ширине ещё оценивается (при 1–2 интервалах нет внутреннего узла, и оценка по ширине нулевая);
// с подводом тепла, проинтегрированным по ячейке, он даёт ошибку по ширине полного расчёта с
// точностью −10…+20 % (7–10 мм; раньше — от 0.3 до 1.4 раза).
// Допуск по времени — грубый: при 1 K ошибка по ширине та же, что при 0.1 K (±3% на 2–10 мм), а расчёт
// вдвое дешевле; без допуска (шаги во всю фазу) оценка по ширине рушится (почти нулевая)
const Y_SEARCH_INTERVALS_X = 3;
const Y_SEARCH_TIME_TOLERANCE_K = 1;

// Ограничения солвера и времени расчета
// Прогресс сообщается при росте на этот шаг (%). Раньше был таймер 40 мс — из-за него
// решения оптимизатора (ранние обрывы) зависели от скорости ПК и прогоны не повторялись
const PROGRESS_REPORT_STEP_PERCENT = 2;
const MAX_TOTAL_TIME_STEPS = 100000;
const MAX_CONSECUTIVE_REJECTIONS = 12;
// Предохранитель от зацикливания итераций Пикара (не настройка: обычно сходятся за 2–7 итераций,
// при отсутствии сходимости цикл прерывается раньше — по скорости сходимости)
const MAX_PICARD_ITERATIONS = 40;
// Доля допуска шага по времени, до которой доводится всё, что решается итерациями: нелинейность шага, момент
// достижения цели, первый шаг фазы (iterationToleranceK). Их ошибка должна быть мала на фоне ошибки самого
// шага; для неявных методов эту долю берут 1–10 % (Hairer, Wanner)
const ITERATION_ERROR_SHARE = 0.01;
// Разрешение показа погрешности, К: с такой точностью она выводится и сравнивается оптимизатором
export const ERROR_RESOLUTION_K = 0.001;
// Поправка на ошибку: уравнение переноса даёт ошибку сеток и шага по времени со знаком, и в результате
// она вычитается (T + e). Допуски и показанная ошибка относятся к исправленному результату, т.е. к остатку —
// ошибке самой оценки. Подобранных коэффициентов в нём нет:
//  - сетки — остаток измеряется для каждой задачи по паре пробных расчётов (gridRemainders);
//  - шаг по времени — остаток считается вместе с самой ошибкой, по следующему члену разложения ошибки шага
//    (nextOrderSource, поле M)
// Остатки трёх частей не связаны между собой: они от разных сеток и от шага по времени, и знак у каждого свой. Поэтому
// они складываются как независимые погрешности — корень из суммы квадратов (GUM, JCGM 100:2008). Сумма модулей
// предполагала бы, что все три наибольшие и направлены в одну сторону
const combinedError = (x, y, t) => Math.sqrt(x * x + y * y + t * t);
// Шаг по времени выбирается по локальной ошибке схемы второго порядка (∝ dt³), поэтому число шагов
// ∝ допуск^(−1/3) (измерено −0,27…−0,33), а остаток по времени ∝ dt³ — пропорционален допуску
const stepCountFactor = (toleranceFromK, toleranceToK) => Math.cbrt(toleranceFromK / toleranceToK);
// Нагрузка (cpuWorkloadUnits) считается в «операциях умножения-сложения» решателя и переноса ошибки:
// 1 единица ≈ 1,2 нс на типичном ПК, т.е. 1 млн единиц ≈ 1,2 мс расчёта
const MAX_TOTAL_CPU_UNITS = 40000000000;
// Модель нагрузки (условные единицы): сборка узла и проход итерации Пикара по ленточной матрице
const ASSEMBLY_COST_PER_NODE = 128;
const chordPassCost = (size2D, bandWidth) => size2D * (2 * bandWidth + ASSEMBLY_COST_PER_NODE);
const picardPassCost = (size2D, bandWidth) => size2D * bandWidth * bandWidth + chordPassCost(size2D, bandWidth);

// Регулятор шага по времени. Шаг выбирается по ошибке (без запаса: шаги по ошибке не отклоняются,
// запас был бы тем же, что меньший timeToleranceK). Растёт он за шаг не больше чем в BDF2_MAX_STEP_RATIO раз —
// предел, до которого схема устойчива; уменьшается — не больше чем вдвое: это сглаживает скачки оценки ошибки
const DT_MIN_SUCCESS_SHRINK = 0.50;
// Проба на старте фазы: ошибка пробы (удвоение шага Эйлера) растёт с шагом h как h^q, q ∈ [1/2, 2].
// Нижняя граница — отклик полубесконечного тела на скачок граничных условий (~√t), верхняя —
// порядок локальной ошибки Эйлера на гладком решении (h²). Шаг, пересчитанный с q = 1/2,
// гарантированно укладывается в допуск: при любом q из диапазона ошибка падает не медленнее
const PROBE_ERROR_ORDER_MIN = 0.5;
const PROBE_ERROR_ORDER_MAX = 2;
// Шаг не удался (итерации не сходятся, матрица вырождена) — шаг делится пополам
const DT_FAILURE_SHRINK = 0.5;
// Схема по времени: BDF2 (второй порядок) с переменным шагом; первый шаг фазы и шаги после разрывов — неявный Эйлер.
// BDF2 с переменным шагом нуль-устойчив при отношении соседних шагов ω < 1 + √2; при большем — шаг Эйлера
const BDF2_MAX_STEP_RATIO = 1 + Math.SQRT2;
// шаг, выросший ровно до предела, — ещё BDF2 (отношение считается с округлением)
const isBdf2StepRatio = (ratio) => ratio > 0 && ratio <= BDF2_MAX_STEP_RATIO * (1 + 4 * Number.EPSILON);

// Цель нагрева «средняя температура при гибке»: в момент гибки (после паузы) профиль по толщине как можно ближе
// к target.value (не задано — середина диапазона формования материала) — средняя по толщине равна ей. Время нагрева сдвигает
// профиль почти целиком, поэтому это и есть наименьшее среднеквадратичное отклонение (проверено: время
// отличается не больше чем на 2,5 %, отклонение — на сотые K). Время нагрева подбирается (simulateFormingCenter)
export const FORMING_CENTER_TARGET = "formingCenter";

// Базовые математические утилиты
const clamp = (v, min, max) => (v < min ? min : (v > max ? max : v));
const toKelvin = c => c + 273.15;
const validPositive = v => Number.isFinite(v) && v > 0;

// ============================================================================
// 2. ВАЛИДАЦИЯ И НАСТРОЙКИ СЕТКИ
// ============================================================================

function normalizeMachine(machine) {
    if (!machine || typeof machine !== "object") return null;
    if (!Array.isArray(machine.heaters) || machine.heaters.length !== 2) return null;

    const top = machine.heaters[0];
    const bot = machine.heaters[1];
    const globalOffset = Number.isFinite(machine.pidPhaseOffsetSeconds) ? machine.pidPhaseOffsetSeconds : 0;

    const applyOffset = (pid) => {
        if (!pid) return null;
        return {
            ...pid,
            phaseSeconds: (pid.phaseSeconds || 0) + globalOffset
        };
    };

    const mergedBotPid = (top.pid || bot.pid)
        ? { ...(top.pid || {}), ...(bot.pid || {}) }
        : null;

    return {
        ...machine,
        heaters: [
            { ...top, pid: applyOffset(top.pid) },
            { ...top, ...bot, pid: applyOffset(mergedBotPid) }
        ]
    };
}

function validateSimulationParams({ thicknessMm, material, machine, simulation }) {
    const errors = [];

    if (!validPositive(thicknessMm)) errors.push("Invalid thickness.");
    if (!material || typeof material !== "object") errors.push("Invalid material model.");
    if (!machine || typeof machine !== "object") {
        errors.push("Invalid machine.");
    } else if (!Array.isArray(machine.heaters) || machine.heaters.length !== 2) {
        errors.push("Exactly two heaters are required.");
    } else {
        machine.heaters.forEach((h, idx) => {
            if (!h || typeof h !== "object") {
                errors.push(`Heater[${idx}] must be an object.`);
                return;
            }
            if (!validPositive(h.boxOpeningDistanceMm)) {
                errors.push(`Heater[${idx}].boxOpeningDistanceMm must be a positive number.`);
            }
            // у нижнего нагревателя профиль может быть не задан — берётся у верхнего (normalizeMachine)
            const box = h.box ?? machine.heaters[0]?.box;
            boxProfileErrors(box).forEach((e) => errors.push(`Heater[${idx}] box profile: ${e}`));
            if (!validPositive(h.convectionTransitionFactor)) {
                errors.push(`Heater[${idx}].convectionTransitionFactor must be a positive number.`);
            }
            if (!validPositive(h.ambientConvectionCoefficient)) {
                errors.push(`Heater[${idx}].ambientConvectionCoefficient must be a positive number.`);
            }
        });
    }
    if (!simulation || typeof simulation !== "object") {
        errors.push("Simulation parameters are missing.");
    } else {
        // Ширина области считается сама; oneDimensional = true — расчёт только по толщине (1D)
        if (simulation.oneDimensional !== undefined && typeof simulation.oneDimensional !== "boolean") errors.push("oneDimensional must be true or false.");
        if (!Number.isFinite(simulation.temperatures?.initialC) || !Number.isFinite(simulation.temperatures?.ambientC)) errors.push("temperatures.initialC and temperatures.ambientC are required.");
        if (!validPositive(simulation.maxTimeSeconds)) errors.push("maxTimeSeconds must be a positive number.");
        if (simulation.target?.type === FORMING_CENTER_TARGET) {
            // значение необязательно: без него — середина диапазона формования материала
            const lo = material?.minFormingTemp, hi = material?.maxFormingTemp, goal = simulation.target.value;
            if (goal !== undefined && !Number.isFinite(goal)) errors.push("Enter the target temperature.");
            else if (goal <= simulation.temperatures?.initialC) errors.push("The target temperature must be above the initial sheet temperature.");
            if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo < hi)) errors.push("The material needs min. and max. forming temperatures for this heating target.");
        } else if (!simulation.target || !["time", "minTemperature", "surfaceTemperature"].includes(simulation.target.type) || !Number.isFinite(simulation.target.value)) {
            errors.push("target must be { type: 'time' | 'minTemperature' | 'surfaceTemperature', value } or { type: 'formingCenter', value? }.");
        }
    }

    if (errors.length > 0) {
        return { isValid: false, errors };
    }

    const am = simulation.accuracyMode;
    if (am && typeof am === "object" && am.errorTargetK !== undefined) {
        if (!validPositive(am.errorTargetK)) errors.push("Invalid custom parameter: errorTargetK must be a positive number.");
    } else if (am && typeof am === "object") {
        // задание частей по отдельности — для расчётов подбора внутри модели
        const is1DMode = simulation.oneDimensional === true;
        if (!validPositive(am.gridErrorXK)) {
            errors.push("Invalid custom parameter: gridErrorXK must be a positive number.");
        }
        if (!is1DMode && !validPositive(am.gridErrorYK)) {
            errors.push("Invalid custom parameter: gridErrorYK must be a positive number.");
        }
        if (!validPositive(am.timeToleranceK)) {
            errors.push("Invalid custom parameter: timeToleranceK must be a positive number.");
        }
    }

    return errors.length > 0 ? { isValid: false, errors } : { isValid: true };
}

// Конец зоны нагрева по ширине (мм): берём максимум из верхней и нижней конвективных зон
// Профиль короба (справочник Box profiles): контур стенки от конца губки (x = 0, y > 0), овал ТЭНа,
// степени черноты, яркость стенок c, нагрев профиля β
function boxProfileErrors(box) {
    if (!box || typeof box !== "object") return ["is missing."];
    const errors = [];
    const c = box.wallContour;
    if (!Array.isArray(c) || c.length < 2 || !c.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
        errors.push("wallContour must be at least two [y, x] points.");
    } else {
        if (!(c[0][0] > 0) || c[0][1] !== 0) errors.push("wallContour must start at the lip end: y > 0, x = 0.");
        if (c.some(([y, x]) => y < 0 || x < 0)) errors.push("wallContour points must have y ≥ 0 and x ≥ 0.");
    }
    if (!validPositive(box.heaterWidthMm)) errors.push("heaterWidthMm must be a positive number.");
    if (!validPositive(box.heaterHeightMm)) errors.push("heaterHeightMm must be a positive number.");
    if (!(Number.isFinite(box.heaterOffsetMm) && box.heaterOffsetMm >= 0)) errors.push("heaterOffsetMm must be a non-negative number.");
    const fraction = (v, open) => Number.isFinite(v) && (open ? v > 0 : v >= 0) && v <= 1;
    if (!fraction(box.heaterEmissivity, true)) errors.push("heaterEmissivity must be in (0, 1].");
    if (!fraction(box.profileEmissivity, true)) errors.push("profileEmissivity must be in (0, 1].");
    if (box.wallBrightness !== undefined && box.wallBrightness !== null && !fraction(box.wallBrightness)) errors.push("wallBrightness must be between 0 and 1.");
    if (box.profileHeating !== undefined && box.profileHeating !== null && !fraction(box.profileHeating)) errors.push("profileHeating must be between 0 and 1.");
    return errors;
}

function getHeatedZoneEndMm(machine) {
    const mach = normalizeMachine(machine);
    if (!mach) return NaN;
    const topEnd = getConvectionZone(mach.heaters[0]).transitionEndMm;
    const botEnd = getConvectionZone(mach.heaters[1]).transitionEndMm;
    return Math.max(topEnd, botEnd);
}

// ============================================================================
// 3. ГЕНЕРАТОРЫ НЕРАВНОМЕРНЫХ ПРОСТРАНСТВЕННЫХ СЕТОК
// ============================================================================

// Сетка по толщине по готовым координатам узлов (шаги, половинные ячейки, обратные интервалы)
function gridFromCoordinatesX(coords) {
    const nodeCount = coords.length;
    const x = Float64Array.from(coords);
    const dx = new Float64Array(nodeCount - 1);
    for (let i = 0; i < nodeCount - 1; i++) {
        const diff = x[i + 1] - x[i];
        dx[i] = diff < MIN_GEOMETRIC_STEP_MM ? MIN_GEOMETRIC_STEP_MM : diff;
    }
    const dxHat = new Float64Array(nodeCount);
    dxHat[0] = 0.5 * dx[0];
    for (let i = 1; i < nodeCount - 1; i++) dxHat[i] = 0.5 * (dx[i - 1] + dx[i]);
    dxHat[nodeCount - 1] = 0.5 * dx[nodeCount - 2];
    const invDxH = new Float64Array(nodeCount);
    const invDxL = new Float64Array(nodeCount);
    const invDxR = new Float64Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) {
        invDxH[i] = 1000.0 / dxHat[i];
        if (i > 0) invDxL[i] = 1000.0 / dx[i - 1];
        if (i < nodeCount - 1) invDxR[i] = 1000.0 / dx[i];
    }
    return { x, dx, dxHat, invDxH, invDxL, invDxR, nodeCount };
}

function uniformCoordinatesX(thicknessMm, intervals) {
    return Array.from({ length: intervals + 1 }, (_, i) => i === intervals ? thicknessMm : thicknessMm * i / intervals);
}

// Узлы, сгущённые к обеим поверхностям (узлы Чебышёва): для грубого расчёта, у которого профиля ещё нет
function surfaceRefinedCoordinatesX(thicknessMm, intervals) {
    return Array.from({ length: intervals + 1 }, (_, i) => i === intervals ? thicknessMm : thicknessMm * (1 - Math.cos(Math.PI * i / intervals)) / 2);
}

// Расстановка узлов по толщине. Схема второго порядка: вклад ячейки в ошибку ∝ h²·|T''|, и при
// заданном числе узлов ошибка наименьшая, когда этот вклад одинаков во всех ячейках: плотность узлов
// ρ ∝ √|T''|. По уравнению теплопроводности T'' = Ṫ/α — узлы гуще там, где температура меняется
// быстрее: у поверхностей сразу после выключения нагрева (слой остывания толщиной √(α·t)).
// Ошибка оценивается по всей толщине, поэтому кривизна — по всей толщине, без весов по месту.
// profile — расчёт, по которому берётся кривизна: максимум |T''| в конце нагрева и в момент гибки; more — ещё профили оси
// (по грубому 2D-расчёту: отток тепла вбок изгибает профиль и там, где 1D-профиль прямой)
function curvatureCoordinatesX(profile, intervals) {
    // √|T''| каждой фазы на её сетке
    const densities = [profile.heating, profile.pause, ...(profile.more || [])].map(({ xCoordinatesMm: px, T, Ny = profile.Ny }) => {
        const m = px.length, d = new Float64Array(m);
        for (let i = 1; i < m - 1; i++) {
            const h0 = px[i] - px[i - 1], h1 = px[i + 1] - px[i];
            d[i] = Math.sqrt(Math.abs(2 * ((T[(i + 1) * Ny] - T[i * Ny]) / h1 - (T[i * Ny] - T[(i - 1) * Ny]) / h0) / (h0 + h1)));
        }
        d[0] = d[1];
        d[m - 1] = d[m - 2];
        return { px, d };
    });
    // Плотность — наибольшая из фаз (между узлами — линейно) в узлах обеих сеток
    const xs = Float64Array.from(new Set(densities.flatMap(({ px }) => Array.from(px)))).sort();
    const n = xs.length;
    const w = new Float64Array(n);
    for (const { px, d } of densities) {
        let k = 0;
        for (let i = 0; i < n; i++) {
            while (k < px.length - 2 && px[k + 1] < xs[i]) k++;
            const s = Math.min(1, Math.max(0, (xs[i] - px[k]) / (px[k + 1] - px[k])));
            const v = d[k] + s * (d[k + 1] - d[k]);
            if (v > w[i]) w[i] = v;
        }
    }
    // Накопленный интеграл плотности (плотность линейна между узлами расчёта)
    const cum = new Float64Array(n);
    for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + 0.5 * (w[k] + w[k - 1]) * (xs[k] - xs[k - 1]);
    const L = xs[n - 1], total = cum[n - 1];
    if (!(total > 0)) return uniformCoordinatesX(L, intervals);
    const x = [0];
    let k = 0;
    for (let i = 1; i < intervals; i++) {
        const target = total * i / intervals;
        while (k < n - 2 && cum[k + 1] < target) k++;
        // w0·u + slope·u²/2 = r на отрезке [xs[k], xs[k+1]]
        const h = xs[k + 1] - xs[k], r = target - cum[k], w0 = w[k], slope = (w[k + 1] - w0) / h;
        const disc = w0 * w0 + 2 * slope * r;
        const u = disc > 0 && w0 + Math.sqrt(disc) > 0 ? 2 * r / (w0 + Math.sqrt(disc)) : h * r / (cum[k + 1] - cum[k]);
        x.push(xs[k] + Math.min(h, Math.max(0, u)));
    }
    x.push(L);
    return x;
}

// Сетка по толщине под допустимую ошибку targetK. Подбирается 1D-расчётами оси: их ошибка по толщине
// совпадает с 2D в пределах нескольких процентов, а стоят они как 2D, делённый на число столбцов.
// Точность по времени этим расчётам не нужна: оценка ошибки по толщине от неё почти не зависит
// (допуск 0.03 K и без ограничения — разница до 3 %), поэтому шаг по времени ограничен только
// устройством регулятора (рост за шаг, фазы), без допуска. Так подбор в 2–4 раза дешевле и сетка не
// зависит от допуска основного расчёта.
// 1. Равномерная сетка из наименьшего числа интервалов — грубый профиль и первая оценка числа
//    интервалов по второму порядку схемы: n·√(ошибка / цель).
// 2. Узлы по кривизне грубого профиля. Тонкий слой остывания у поверхности на грубой сетке не виден,
//    поэтому такая расстановка плохая, и её ошибка говорит о расстановке, а не о числе узлов:
//    по ней ничего не прогнозируется — то же число интервалов переставляется по своему профилю.
// 3. Дальше — только сетки по кривизне профиля с сетки по кривизне: ошибка зависит от числа узлов,
//    число интервалов прогнозируется по второму порядку. Готово, когда ошибка не выше цели, а меньшее
//    число интервалов либо уже проверено и не годится, либо по прогнозу не даст цели
// start — { profile, intervals }: известный профиль и прогноз числа интервалов (без пробных этапов)
function searchGridX({ thicknessMm, material, machine, simulation }, targetK, start = null) {
    let coords = start ? curvatureCoordinatesX(start.profile, start.intervals) : uniformCoordinatesX(thicknessMm, MIN_GRID_NODES_X);
    let stage = start ? "curvature" : "uniform";      // uniform → rough (по грубому профилю) → curvature
    let failedBelow = 0;        // наибольшее число интервалов, где цель не достигнута
    let best = null;            // наименьшее число интервалов с достигнутой целью
    let cpuUnits = 0;
    for (;;) {
        const intervals = coords.length - 1;
        const run = simulate2DHeating({
            thicknessMm,
            material,
            machine,
            simulation: { ...simulation, oneDimensional: true, accuracyMode: { gridErrorXK: targetK, gridErrorYK: targetK, timeToleranceK: Number.MAX_VALUE } },
            gridCoordinatesX: coords,
            subtractError: false
        });
        if (!run?.temperatureProfile) return null;
        cpuUnits += run.technicalMetrics.cpuWorkloadUnits;
        const errorK = run.technicalMetrics.accuracy.spatialGridErrorXC;
        if (stage === "rough") {
            coords = curvatureCoordinatesX(run.temperatureProfile, intervals);
            stage = "curvature";
            continue;
        }
        const predicted = Math.max(MIN_GRID_NODES_X, Math.ceil(intervals * Math.sqrt(errorK / targetK)));
        if (stage === "uniform") {
            coords = curvatureCoordinatesX(run.temperatureProfile, Math.min(MAX_NODES_X - 1, predicted));
            stage = "rough";
            continue;
        }
        const reached = errorK <= targetK;
        const phaseOf = (r) => ({
            heatingTimeSeconds: r.heatingTimeSeconds,
            heatingSteps: r.technicalMetrics.iterations.heatingTimeSteps,
            totalSteps: r.technicalMetrics.iterations.totalTimeSteps,
            heatingEndErrorK: r.technicalMetrics.accuracy.spatialGridErrorXHeatingEndC,
            surfErrorK: r.technicalMetrics.accuracy.spatialGridErrorXSurfaceC,
            profile: r.temperatureProfile
        });
        if (reached && (!best || intervals < best.coords.length - 1)) best = { coords, errorK, ...phaseOf(run) };
        if (!reached) failedBelow = Math.max(failedBelow, intervals);
        let next = Math.min(MAX_NODES_X - 1, Math.max(failedBelow + 1, predicted));
        if (best) next = Math.min(next, best.coords.length - 1);
        if (best && next >= best.coords.length - 1) return { ...best, cpuUnits };
        // Предел числа узлов: цель недостижима — самая мелкая сетка
        if (next === intervals) return { coords, errorK, ...phaseOf(run), cpuUnits };
        coords = curvatureCoordinatesX(run.temperatureProfile, next);
    }
}

// Сетки по толщине для нагрева и паузы. Нагреву хватает меньшего числа узлов (в конце нагрева тонких
// слоёв нет), а длится он долго; паузе нужны узлы у поверхностей под слой остывания. В конце нагрева
// сетка перестраивается (поля переносятся интерполяцией, её ошибка входит в оценку).
// Цель делится между фазами по минимуму цены: ошибка фазы ∝ 1/N², цена ∝ N·(шагов фазы), и при
// заданной сумме ошибок цена наименьшая, когда ошибки фаз относятся как их цены. Доля нагрева
// s = цена нагрева / (цена нагрева + цена паузы); сетка нагрева — под s·цель в конце нагрева.
// Сетка паузы: расстановка — по расчёту с одной сеткой (кривизна в момент гибки), число узлов —
// пока ошибка в момент гибки (с пришедшей из нагрева) не выше цели: часть паузы убывает как 1/N²,
// пришедшая из нагрева от сетки паузы не зависит — она оценивается по двум расчётам
function autoCoordinatesX(params, targetK) {
    const { simulation, thicknessMm } = params;
    const single = searchGridX(params, targetK);
    if (!single) return null;
    let cpuUnits = single.cpuUnits;
    // Итог: сетки и данные 1D-расчёта оси для оценки нагрузки (время нагрева, шаги фаз)
    const finish = (coords, pauseCoords, errorK) => ({
        coords, pauseCoords, errorK, cpuUnits,
        heatingTimeSeconds: single.heatingTimeSeconds, heatingSteps: single.heatingSteps, totalSteps: single.totalSteps
    });
    if (!((simulation.cooling?.timeSeconds || 0) > 0)) return finish(single.coords, null, single.errorK);
    const heatParams = { ...params, simulation: { ...simulation, cooling: { ...simulation.cooling, timeSeconds: 0 } } };
    const steps = { heat: single.heatingSteps, pause: Math.max(1, single.totalSteps - single.heatingSteps) };
    const nPause0 = single.coords.length - 1;
    // Доля нагрева — по ценам фаз при одной сетке (уточнение по найденной сетке нагрева почти не меняет
    // её, а стоит ещё одного подбора). Прогноз числа узлов нагрева — по ошибке конца нагрева одной сетки
    // (порядок 2), расстановка — по её профилю конца нагрева: если прогноз не меньше одной сетки,
    // перестройка не окупится
    const heatProfile = { Ny: single.profile.Ny, heating: single.profile.heating, pause: single.profile.heating };
    const share = steps.heat / (steps.heat + steps.pause);
    const heatTargetK = share * targetK;
    const predicted = Math.ceil(nPause0 * Math.sqrt(single.heatingEndErrorK / heatTargetK));
    if (predicted >= nPause0) return finish(single.coords, null, single.errorK);
    const heat = searchGridX(heatParams, heatTargetK, { profile: heatProfile, intervals: Math.max(MIN_GRID_NODES_X, predicted) });
    if (!heat) return null;
    cpuUnits += heat.cpuUnits;
    // Сетка нагрева не мельче одной сетки — перестройка не нужна
    if (heat.coords.length >= single.coords.length) return finish(single.coords, null, single.errorK);
    const runWith = (pauseCoords) => {
        const r = simulate2DHeating({
            thicknessMm,
            material: params.material,
            machine: params.machine,
            // нагрев — без допуска по времени, как в подборе сетки нагрева (ошибка по толщине в конце нагрева
            // от шага почти не зависит), пауза — с заданным
            simulation: { ...simulation, oneDimensional: true, accuracyMode: { gridErrorXK: targetK, gridErrorYK: targetK, timeToleranceK, heatingTimeToleranceK: Number.MAX_VALUE } },
            gridCoordinatesX: heat.coords,
            gridCoordinatesXPause: pauseCoords,
            subtractError: false
        });
        if (!r?.temperatureProfile) return null;
        cpuUnits += r.technicalMetrics.cpuWorkloadUnits;
        return r;
    };
    // Паузу считаем с заданным шагом по времени: после перестройки остывание у поверхности идёт по
    // грубой сетке, и при крупных шагах источник ошибки сетки занижается (в отличие от одной сетки)
    const { timeToleranceK } = resolveSimulationConfig(simulation);
    let pause = single.coords;
    let run = runWith(pause);
    if (!run) return null;
    let errorK = run.technicalMetrics.accuracy.spatialGridErrorXEndC;
    let prev = null;            // [число интервалов, ошибка] прошлого расчёта
    let best = errorK <= targetK ? { pause, errorK } : null;
    let failedBelow = errorK <= targetK ? 0 : pause.length - 1;
    for (;;) {
        const n = pause.length - 1;
        // ошибка при гибке = c + B/n²: c — пришедшая из нагрева (по двум расчётам; по одному —
        // не больше ошибки конца нагрева), B/n² — набранная в паузе
        let carried = Math.min(errorK, run.technicalMetrics.accuracy.spatialGridErrorXHeatingEndC);
        if (prev && prev[0] !== n) {
            const a = 1 / (n * n), b = 1 / (prev[0] * prev[0]);
            const B = (errorK - prev[1]) / (a - b);
            if (B > 0) carried = Math.max(0, errorK - B * a);
        }
        if (!(carried < targetK)) break; // пришедшая из нагрева уже съела цель — без перестройки
        const next = Math.min(MAX_NODES_X - 1, Math.max(MIN_GRID_NODES_X, failedBelow + 1, Math.ceil(n * Math.sqrt((errorK - carried) / (targetK - carried)))));
        if (best && next >= best.pause.length - 1) {
            return finish(heat.coords, best.pause, best.errorK);
        }
        if (next === n) break;
        prev = [n, errorK];
        pause = curvatureCoordinatesX(run.temperatureProfile, next);
        run = runWith(pause);
        if (!run) return null;
        errorK = run.technicalMetrics.accuracy.spatialGridErrorXEndC;
        if (errorK <= targetK && (!best || next < best.pause.length - 1)) best = { pause, errorK };
        if (errorK > targetK) failedBelow = Math.max(failedBelow, next);
    }
    return best ? finish(heat.coords, best.pause, best.errorK) : finish(single.coords, null, single.errorK);
}

// Число интервалов зоны нагрева по ширине под допустимую ошибку сетки по ширине.
// Ошибка по ширине рождается боковым потоком у края проёма, поэтому подбор — грубыми 2D-расчётами
// (Y_SEARCH_INTERVALS_X интервалов по толщине, допуск по времени Y_SEARCH_TIME_TOLERANCE_K). Порядок
// сходимости по ширине на разных листах разный (от 1 до 2), поэтому прогноз — по двум ближайшим
// расчётам в логарифмах (e ∝ n^−p), а без пары — по порядку схемы 2. Расчёты сужают вилку
// «не достигнута — достигнута», пока она не сойдётся в соседние числа интервалов или следующий расчёт
// перестанет окупаться.
// onRun(нагрузка подбора, { cpuUnits, Ny } расчёта, узлов по ширине у следующего) — для прогресса;
// mainCpuAt({ cpuUnits, Ny } расчёта, узлов по ширине) — прогноз нагрузки основного расчёта
// heatingTimeS — ожидаемое время нагрева (из подбора сетки по толщине)
function autoZoneIntervalsY({ thicknessMm, material, machine, simulation, heatingTimeS, runCache = null }, targetK, onRun = null, mainCpuAt = null, searchGoalK = targetK, gridX = null, timeToleranceK = null) {
    let cpuUnits = 0;
    // не мельче, чем у основного расчёта (в быстром режиме его шаги крупнее)
    const searchTimeToleranceK = timeToleranceK ?? Math.max(Y_SEARCH_TIME_TOLERANCE_K, resolveSimulationConfig(simulation).timeToleranceK);
    const runAt = (intervals, intervalsX) => {
        const run = simulate2DHeating({
            thicknessMm,
            material,
            machine,
            simulation: { ...simulation, oneDimensional: false, accuracyMode: { gridErrorXK: targetK, gridErrorYK: targetK, timeToleranceK: searchTimeToleranceK } },
            gridCoordinatesX: gridX ? gridX.heating : uniformCoordinatesX(thicknessMm, intervalsX),
            gridCoordinatesXPause: gridX ? gridX.pause : null,
            gridZoneIntervalsY: intervals,
            heatingTimeEstimateS: heatingTimeS,
            subtractError: false,
            runCache
        });
        if (!run?.temperatureProfile) return null;
        cpuUnits += run.technicalMetrics.cpuWorkloadUnits;
        return run;
    };
    const runs = new Map();     // интервалы → { ошибка, нагрузка расчёта, итоговое число узлов по ширине }
    const errorAt = (intervals) => {
        if (!runs.has(intervals)) {
            const run = runAt(intervals, Y_SEARCH_INTERVALS_X);
            if (!run) return NaN;
            const acc = run.technicalMetrics.accuracy;
            runs.set(intervals, { errorK: acc.spatialGridErrorYC, axisK: acc.spatialGridErrorYAxisC, zoneK: acc.spatialGridErrorYZoneC, zonePosMm: acc.bendZoneBoundaryPosMm, snapshots: run.errorSnapshots, timeToleranceK: searchTimeToleranceK, cpuUnits: run.technicalMetrics.cpuWorkloadUnits, Ny: run.temperatureProfile.Ny });
        }
        return runs.get(intervals).errorK;
    };
    // Порядок прогноза — подогнанный, если он в пределах наблюдаемого: от 1 (толстые листы, край
    // проёма) до порядка схемы 2. Подгонка вне пределов — расчёты ещё не в асимптотике (на грубых
    // сетках ошибка скачет, бывает и рост с числом интервалов): прогноз по порядку схемы
    const SCHEME_ORDER = 2, MIN_ORDER_Y = 1;
    const search = (goalK) => {
        let failed = null;          // [интервалы, ошибка]: наибольшее число, где цель не достигнута
        let reached = null;         // наименьшее число, где достигнута
        // уже сделанные расчёты (повторный подбор с исправленной целью) сразу дают вилку
        for (const [m, r] of runs) {
            if (r.errorK <= goalK) { if (!reached || m < reached[0]) reached = [m, r.errorK]; } else if (!failed || m > failed[0]) failed = [m, r.errorK];
        }
        let last = null;
        let n = failed && reached ? failed[0] : MIN_ZONE_INTERVALS_Y;
        for (;;) {
            const e = errorAt(n);
            if (!Number.isFinite(e)) return null;
            if (e <= goalK) { if (!reached || n < reached[0]) reached = [n, e]; } else if (!failed || n > failed[0]) failed = [n, e];
            const lo = failed ? failed[0] + 1 : MIN_ZONE_INTERVALS_Y;
            if (reached && reached[0] <= lo) return reached[0];
            // прогноз: по паре (вилка или два последних расчёта), иначе по порядку схемы
            const pair = failed && reached ? [failed, reached] : last ? [last, [n, e]] : null;
            let order = SCHEME_ORDER;
            if (pair && pair[0][0] !== pair[1][0] && pair[0][1] > 0 && pair[1][1] > 0) {
                const p = Math.log(pair[0][1] / pair[1][1]) / Math.log(pair[1][0] / pair[0][0]);
                order = p >= MIN_ORDER_Y ? Math.min(SCHEME_ORDER, p) : SCHEME_ORDER;
            }
            // от расчёта, чья ошибка ближе всего к цели (в логарифмах)
            const near = (pair || [[n, e]]).filter((q) => q[1] > 0);
            const base = near.length ? near.reduce((a, b) => (Math.abs(Math.log(a[1] / goalK)) <= Math.abs(Math.log(b[1] / goalK)) ? a : b)) : [n, e];
            let next = Math.max(lo, Math.ceil(base[0] * Math.pow(base[1] / goalK, 1 / order)));
            if (reached) {
                next = Math.min(reached[0] - 1, next);
                // ещё один расчёт подбора — только если он окупается: экономия основного расчёта на
                // (reached − next) интервалах больше цены самого расчёта подбора (уже сделанный — бесплатен)
                const r = runs.get(reached[0]);
                if (mainCpuAt && !runs.has(next)) {
                    const saving = mainCpuAt(r, r.Ny) - mainCpuAt(r, r.Ny - (reached[0] - next));
                    if (saving <= r.cpuUnits * next / reached[0]) return reached[0];
                }
            }
            if (next >= MAX_NODES_Y) return reached ? reached[0] : n;
            // прогресс: нагрузка основного расчёта — по этому расчёту, с узлами по ширине следующего
            if (onRun) onRun(cpuUnits, runs.get(n), runs.get(n).Ny + next - n);
            last = [n, e];
            n = next;
        }
    };
    // без поиска: только пробные расчёты по запросу (probe)
    if (searchGoalK === null) return { runs, probe: (n) => (Number.isFinite(errorAt(n)) ? runs.get(n) : null), cpu: () => cpuUnits };
    const intervals = search(searchGoalK);
    if (intervals == null) return null;
    // probe(n) — ещё один расчёт подбора (для деления общей цели); нагрузка — в cpu()
    return { intervals, errorK: runs.get(intervals).errorK, cpuUnits, run: runs.get(intervals), runs, probe: (n) => (Number.isFinite(errorAt(n)) ? runs.get(n) : null), cpu: () => cpuUnits };
}

// ОСТАТОК СЕТОК. Найденная ошибка сеток вычитается из результата, и остаётся ошибка самой оценки. Она измеряется, а
// не подбирается: задача решается на нескольких сетках, у каждой следующей интервалов вдвое больше, и исправленные
// результаты сравниваются. Расхождение соседних Δ — остаток редкой минус остаток частой, поэтому
//   остаток самой частой сетки  R = Δ/(2^p − 1)  (Grid Convergence Index, Роуч),
//   остаток каждой более редкой  R′ ≤ R + Δ.
// Порядок p — тот, с которым между последними сетками убывает сама ошибка (не выше порядка схемы): остаток убывает
// быстрее, поэтому оценка — с запасом
const SCHEME_ORDER = 2, MIN_ERROR_ORDER = 1;
const observedOrder = (e1, n1, e2, n2) => (e1 > 0 && e2 > 0 ? Math.log(e1 / e2) / Math.log(n2 / n1) : NaN);
// порядок вне пределов схемы — сетки ещё не в асимптотике: наименьший, прогноз с запасом
const limitedOrder = (q) => (q >= MIN_ERROR_ORDER ? Math.min(SCHEME_ORDER, q) : MIN_ERROR_ORDER);
const maxOf = (values) => values.reduce((m, v) => Math.max(m, v), 0);
const meanOverX = (x, values) => {
    let sum = 0;
    for (let i = 0; i + 1 < x.length; i++) sum += 0.5 * (values[i] + values[i + 1]) * (x[i + 1] - x[i]);
    return sum / (x[x.length - 1] - x[0]);
};
// Измеренный остаток: [ошибка сетки, остаток] от частой сетки к редкой; errors — ошибки сеток от редкой к частой,
// diffs — расхождения соседних
function measuredRemainder(errors, diffs) {
    const last = errors.length - 1;
    let rest = diffs[last - 1] / (2 ** limitedOrder(observedOrder(errors[last - 1], 1, errors[last], 2)) - 1);
    const known = [[errors[last], rest]];
    for (let i = last - 1; i >= 0; i--) known.push([errors[i], rest += diffs[i]]);
    return known;
}
// Остаток сетки с ошибкой errorK: между измеренными — степенной закон; у сетки чаще всех измеренных остаток убывает как
// квадрат ошибки (члены следующего порядка ∝ h⁴, сама ошибка ∝ h²), у более редкой растёт пропорционально ей.
// wide — остаток другого снимка: если ошибка больше всех измеренных в своём (1D-профиль в конце долгого нагрева почти
// прямой, и ошибки сетки в нём нет, а в 2D она есть), доля остатка берётся из него
const remainderAt = ({ known, wide }, errorK) => {
    const last = known.length - 1;
    if (errorK > known[last][0]) return wide ? remainderAt({ known: wide }, errorK) : known[last][1] * (known[last][0] > 0 ? errorK / known[last][0] : 1);
    const i = known.findIndex(([e]) => e >= errorK), [e, r] = known[i];
    if (i === 0) return e > 0 ? r * (errorK / e) ** 2 : r;
    const [e0, r0] = known[i - 1];
    return e0 > 0 && r0 > 0 && e > e0 ? r * Math.pow(errorK / e, Math.log(r / r0) / Math.log(e / e0)) : r;
};
// Остатки по расчётам на сетках от редкой к частой (runs — их errorSnapshots) для каждого снимка — конца нагрева и
// момента гибки. part — "X" или "Y": какой сеткой отличаются расчёты. Величины: axis — наибольший по толщине на оси,
// mean — средняя по толщине, critical — в точке, по которой задана цель (в момент цели), zone — у границы зоны гибки (по
// сдвигу границы и по температуре самого холодного слоя от оси до неё). Ошибка сетки — наибольшая по толщине на оси:
// в отдельной точке она меняет знак и бывает случайно близка к нулю
function gridRemainders(runs, part) {
    const perSnapshot = runs[0].map((_, s) => {
        const snaps = runs.map((r) => r[s]), pairs = snaps.slice(1).map((f, i) => [snaps[i], f]);
        const errors = snaps.map((o) => maxOf(o.axis[part]));
        // расхождение исправленных профилей оси в узлах редкой сетки
        const diffs = pairs.map(([c, f]) => c.axis.x.map((x, i) => {
            const { nodes, w } = lagrangeStencil(f.axis.x, x, 4);
            return Math.abs(c.axis.C[i] - nodes.reduce((sum, k, m) => sum + w[m] * f.axis.C[k], 0));
        }));
        const axis = measuredRemainder(errors, diffs.map(maxOf));
        const out = { axis, mean: measuredRemainder(errors, diffs.map((d, i) => meanOverX(pairs[i][0].axis.x, d))), critical: axis, zone: axis };
        if (snaps.every((o) => o.crit?.rateKps > 0)) {
            out.critical = measuredRemainder(snaps.map((o) => o.crit[`axis${part}`]), pairs.map(([c, f]) => Math.abs(c.crit.timeS - f.crit.timeS) * f.crit.rateKps));
        }
        if (part === "Y" && snaps.every((o) => o.zone)) {
            out.zone = measuredRemainder(snaps.map((o, i) => Math.max(errors[i], o.zone.Y)), pairs.map(([{ zone: c }, { zone: f }], i) => {
                const same = c.cold.map(([y, valueC]) => [valueC, f.cold.find(([yF]) => Math.abs(yF - y) < MIN_GEOMETRIC_STEP_MM)]).filter(([, q]) => q);
                return Math.max(maxOf(diffs[i]), Math.abs(c.positionMm - f.positionMm) * f.slopeKPerMm, maxOf(same.map(([valueC, q]) => Math.abs(valueC - q[1]))));
            }));
        }
        return out;
    });
    const reach = (o, kind) => o[kind][o[kind].length - 1][0];
    return perSnapshot.map((out) => Object.fromEntries(Object.keys(out).map((kind) => {
        const widest = perSnapshot.reduce((a, b) => (reach(b, kind) > reach(a, kind) ? b : a));
        return [kind, { known: out[kind], wide: widest === out ? null : widest[kind] }];
    })));
}

// ПРОБНЫЕ РАСЧЁТЫ: по ним измеряется остаток сеток и строится прогноз ошибок.
//  - по толщине — 1D-расчёты оси на трёх сетках: MIN_GRID_NODES_X интервалов, вдвое и вчетверо чаще (узлы — по кривизне
//    профиля, как у основного расчёта);
//  - по ширине — 2D-расчёты с Y_SEARCH_INTERVALS_X интервалами по толщине: от половины наименьшего верного числа
//    интервалов зоны (resolvingZoneIntervals) удвоением, пока ошибка не начнёт убывать закономерно
function probeGrids({ thicknessMm, material, machine, simulation }, probeTargetK) {
    const params = { thicknessMm, material, machine };
    const probe = { ...simulation, exportErrorFields: true, accuracyMode: { gridErrorXK: probeTargetK, gridErrorYK: probeTargetK, timeToleranceK: probeTargetK } };
    const pauseS = simulation.cooling?.timeSeconds || 0;
    const out = { cpuUnits: 0, probe };
    // 1D-расчёт оси; без допуска по времени (Infinity) — только ради профиля
    out.run1D = (heating, pause, timeToleranceK) => {
        const run = simulate2DHeating({
            ...params, subtractError: false, gridCoordinatesX: heating, gridCoordinatesXPause: pauseS > 0 ? pause : null,
            simulation: { ...probe, oneDimensional: true, accuracyMode: { gridErrorXK: probeTargetK, gridErrorYK: probeTargetK, timeToleranceK: Math.min(timeToleranceK, Number.MAX_VALUE) } }
        });
        out.cpuUnits += run?.technicalMetrics?.cpuWorkloadUnits || 0;
        return run?.temperatureProfile ? run : null;
    };
    // Расстановка узлов — одна у всех сеток, по кривизне профиля: на грубой равномерной сетке слой остывания у поверхности
    // не виден, поэтому профиль уточняется ещё одним расчётом
    const first = out.run1D(uniformCoordinatesX(thicknessMm, MIN_GRID_NODES_X), null, Infinity);
    const second = first && out.run1D(curvatureCoordinatesX(first.temperatureProfile, 2 * MIN_GRID_NODES_X), null, Infinity);
    if (!second) return null;
    // порядок у последней пары ниже первого — сетки ещё не в асимптотике, нужна следующая (неразличимо малая ошибка — не в счёт)
    const regular = (a, b) => a.errorSnapshots.every((c, s) => {
        const coarseK = maxOf(c.axis.X), fineK = maxOf(b.errorSnapshots[s].axis.X);
        return fineK <= ERROR_RESOLUTION_K || observedOrder(coarseK, 1, fineK, 2) >= MIN_ERROR_ORDER;
    });
    const runs = [];
    for (let intervals = MIN_GRID_NODES_X; intervals < MAX_NODES_X; intervals *= 2) {
        const run = out.run1D(curvatureCoordinatesX(second.temperatureProfile, intervals), null, probeTargetK), last = runs.length;
        if (!run) return null;
        runs.push(run);
        if (last >= 2 && regular(runs[last - 1], run)) break;
    }
    // редкие сетки, ещё не в асимптотике, — не в счёт
    while (runs.length > 2 && !regular(runs[0], runs[1])) runs.shift();
    const X = gridRemainders(runs.map((r) => r.errorSnapshots), "X");
    const finest = runs[runs.length - 1];
    Object.assign(out, {
        runs, profile: finest.temperatureProfile, heatingTimeSeconds: finest.heatingTimeSeconds,
        heatingSteps: finest.technicalMetrics.iterations.heatingTimeSteps, totalSteps: finest.technicalMetrics.iterations.totalTimeSteps
    });
    if (simulation.oneDimensional === true) {
        out.remainders = X.map((x) => ({ X: x, Y: null }));
        return out;
    }
    // Сетка по толщине у пробных расчётов по ширине — по кривизне 1D-профиля: на нагреве Y_SEARCH_INTERVALS_X
    // интервалов, на паузе вдвое больше (слой остывания у поверхностей). При равномерной сетке слой остывания
    // не разрешён: самый холодный слой и граница зоны сдвинуты, ошибка на границе — не та
    const P = out.profile;
    const searchX = pauseS > 0
        ? { heating: curvatureCoordinatesX({ Ny: P.Ny, heating: P.heating, pause: P.heating }, Y_SEARCH_INTERVALS_X), pause: curvatureCoordinatesX(P, 2 * Y_SEARCH_INTERVALS_X) }
        : { heating: curvatureCoordinatesX(P, Y_SEARCH_INTERVALS_X), pause: null };
    out.searchX = searchX;
    // nMin — наименьшее число интервалов зоны, при котором оценка ошибки по ширине верна
    out.nMin = Math.min(MAX_NODES_Y / 2, resolvingZoneIntervals(material, normalizeMachine(machine), simulation.temperatures.initialC, out.heatingTimeSeconds, pauseS));
    const ys = autoZoneIntervalsY({ ...params, simulation: probe, heatingTimeS: out.heatingTimeSeconds }, probeTargetK, null, null, null, searchX, Y_SEARCH_TIME_TOLERANCE_K);
    let nC = Math.max(MIN_ZONE_INTERVALS_Y, Math.ceil(out.nMin / 2)), rC = ys.probe(nC), rF = rC && ys.probe(2 * nC);
    if (!rF) return null;
    while (!(observedOrder(rC.errorK, 1, rF.errorK, 2) >= MIN_ERROR_ORDER) && 4 * nC <= MAX_NODES_Y - 1) {
        const finer = ys.probe(4 * nC);
        if (!finer) break;
        nC *= 2; rC = rF; rF = finer;
    }
    out.cpuUnits += ys.cpu();
    const Y = gridRemainders([rC.snapshots, rF.snapshots], "Y");
    out.ys = ys;
    out.run2D = rF;
    out.outerY = rF.Ny - (2 * nC + 1);
    // расстановка узлов основного расчёта — и по 2D-профилю: отток тепла вбок изгибает его и там, где 1D-профиль прямой
    out.profile = { ...P, more: rF.snapshots.map(({ axis }) => ({ xCoordinatesMm: axis.x, T: axis.C, Ny: 1 })) };
    out.remainders = X.map((x, s) => ({ X: x, Y: Y[s] }));
    return out;
}
// Остатки сеток для расчётов с отдельными допусками частей (задачи Grid): от допусков они не зависят, поэтому
// измеряются один раз на задачу — с допуском по времени режима optimal
const remaindersCache = new Map();
function measuredRemainders(params) {
    const key = cacheKeyOf(params);
    if (!remaindersCache.has(key)) {
        if (remaindersCache.size >= PLAN_CACHE_LIMIT) remaindersCache.delete(remaindersCache.keys().next().value);
        remaindersCache.set(key, probeGrids(params, ACCURACY_TOLERANCES.optimal.temperatureK)?.remainders ?? null);
    }
    return remaindersCache.get(key);
}

// ДЕЛЕНИЕ ОБЩЕЙ ЦЕЛИ между сетками по толщине и ширине и шагом по времени — по наименьшей нагрузке основного расчёта.
// Допуски относятся к исправленному результату, то есть к остаткам. В каждой выходной величине (ось в конце нагрева и
// в момент гибки, средняя по толщине, граница зоны, время нагрева)
//   √(Rx(e_x)² + Ry(e_y)² + M(tol)²)  ≤  допуск  (combinedError).
//  - Rx, Ry — измеренные остатки сеток (gridRemainders) при ошибке этой сетки;
//  - e_x — ошибка по толщине: по 1D-расчётам, отдельно от сетки нагрева (Nh) и от сетки паузы (N), с поправкой на 2D
//    (отток тепла вбок) — отношением 2D-пробы к 1D-расчёту на той же сетке;
//  - e_y — ошибка по ширине: по пробам, между ними и дальше них — степенным законом;
//  - M — остаток по времени: из той же 2D-пробы, от допуска tol — по 1D-расчётам (timeCurve).
// Для каждых (n, N, Nh) наибольший допуск по времени — по самой нагруженной величине; выбирается наименьшая нагрузка
// (число шагов — stepCountFactor × проход итерации по модели нагрузки, по фазам).
// Выбор проверяется 1D-расчётом на выбранных сетках с выбранным допуском, а число интервалов по ширине далеко за
// пробами — ещё одной пробой. Прогноз уточняется, и выбор повторяется, пока не перестанет меняться.
// limits — допуски: temperatureK — в каждой выходной точке; timeS — время нагрева (ошибка в критической точке в
// момент цели); meanK — ошибка средней по толщине в момент гибки (время нагрева для цели FORMING_CENTER_TARGET).
// probeTargetK — самый строгий из допусков: допуск по времени 1D-расчётов
const MAX_PLAN_CHECKS = 4;
// Допуск по времени — непрерывная величина, и без запаса план попадал бы точно в цель, а полный расчёт — то чуть ниже, то
// чуть выше неё (прогноз расходится с ним на единицы процентов). Повтор удваивает работу, а запас почти ничего не стоит:
// шагов по времени больше лишь на треть его доли. На точность запас не влияет — только на число повторов. С этой же
// точностью проверяется выбор
const PLAN_MARGIN = 0.05;
// Остаток по времени ∝ tol^q, q ≤ 1: Δt ∝ tol^⅓, а остаток убывает с шагом не медленнее, чем сам шаг, — отсюда q ≥ ⅓
const TIME_ORDER_MIN = 1 / 3;
function planErrorBudget({ thicknessMm, material, machine, simulation }, probeTargetK, limits) {
    const params = { thicknessMm, material, machine };
    const probes = probeGrids({ ...params, simulation }, probeTargetK);
    if (!probes) return null;
    const { remainders, ys = null, nMin = 0 } = probes;
    // Ошибки по толщине и остаток по времени в 2D — из самой частой пробы по ширине: отток тепла вбок меняет их против
    // 1D. reference — 1D-расчёт на той же сетке по толщине с тем же допуском: отношение 2D к 1D от сетки почти не зависит
    const reference = ys ? probes.run1D(probes.searchX.heating, probes.searchX.pause, Y_SEARCH_TIME_TOLERANCE_K) : probes.runs[1];
    if (!reference) return null;
    const snapshots = ys ? probes.run2D.snapshots : reference.errorSnapshots;
    let cpuUnits = 0;
    const lastSnapshot = snapshots.length - 1;
    const measure1D = (run) => run.errorSnapshots.map(({ axis, crit }) => ({
        X: maxOf(axis.X), XP: maxOf(axis.XP), XC: maxOf(axis.XC), axis: maxOf(axis.M), mean: meanOverX(axis.x, axis.M), critical: crit?.M || 0
    }));
    const base1D = measure1D(reference);
    // Ошибки 1D-расчётов по числу интервалов: нагрева — в его конце и пришедшая из него к моменту гибки, паузы — набранная
    // в ней; между расчётами и за ними — по порядку соседней пары
    const tables = { X: new Map(), XC: new Map(), XP: new Map() };
    const note = (run, tol) => {
        const errors = measure1D(run), { heating, pause } = run.temperatureProfile;
        tables.X.set(heating.Nx - 1, errors[0].X);
        tables.XC.set(heating.Nx - 1, errors[lastSnapshot].XC);
        tables.XP.set(pause.Nx - 1, errors[lastSnapshot].XP);
        return { N: pause.Nx - 1, Nh: heating.Nx - 1, tol, errors };
    };
    const noted = probes.runs.map((run) => note(run, probeTargetK));
    // Остаток по времени M от допуска — по 1D-расчётам checks с разными допусками. Он растёт вместе с допуском, но не
    // быстрее его. Отдельный расчёт бывает случайно удачным (шаги легли точно к событиям), поэтому значения
    // поднимаются до этих двух границ по соседям; между ними — степенной закон, за крайними — с запасом: вверх M ∝ tol,
    // вниз M ∝ tol^⅓ (Δt ∝ tol^⅓, а остаток убывает не медленнее шага)
    const checks = [noted[1]];
    const timeCurve = (s, key) => {
        const sorted = [...checks].sort((a, b) => a.tol - b.tol), last = sorted.length - 1;
        const tol = sorted.map((c) => c.tol), rest = sorted.map((c) => c.errors[s][key]);
        for (let i = 1; i <= last; i++) rest[i] = Math.max(rest[i], rest[i - 1]);
        for (let i = last - 1; i >= 0; i--) rest[i] = Math.max(rest[i], rest[i + 1] * tol[i] / tol[i + 1]);
        // показатели участков: до первой точки, между точками, после последней
        const order = [TIME_ORDER_MIN, ...rest.slice(1).map((m, i) => Math.log(m / rest[i]) / Math.log(tol[i + 1] / tol[i])), 1];
        // закон участка: values — координаты точек, value — где ищем; опорная точка — верхний край участка (у последнего — нижний)
        const piece = (values, value) => { let i = 0; while (i <= last && values[i] < value) i++; return i; };
        return {
            restAt: (t) => { const i = piece(tol, t), k = Math.min(i, last); return rest[k] * Math.pow(t / tol[k], order[i]); },
            toleranceAt: (m) => {
                if (!(rest[last] > 0)) return Infinity;
                const i = piece(rest, m), k = Math.min(i, last);
                return rest[k] > 0 && order[i] > 0 ? tol[k] * Math.pow(m / rest[k], 1 / order[i]) : tol[k];
            }
        };
    };
    const stepsH0 = probes.heatingSteps, stepsP0 = Math.max(0, probes.totalSteps - stepsH0);
    // степенной закон по таблице [число интервалов, ошибка] (по возрастанию): ближайшая точка не реже n, порядок — соседней пары
    const powerLaw = (table, n) => {
        let i = table.findIndex(([k]) => k >= n);
        if (i < 0) i = table.length - 1;
        const [a, b] = [table[Math.max(0, i - 1)], table[Math.max(1, i)]];
        return table[i][1] * Math.pow(table[i][0] / n, limitedOrder(observedOrder(a[1], a[0], b[1], b[0])));
    };
    const sortedTable = (map) => [...map].sort((a, b) => a[0] - b[0]);
    // выходные величины: XH, XP — ошибки по толщине в узлах (от сеток нагрева и паузы) в долях ошибки 1D-расчёта на той же
    // сетке, y(снимок пробы) — по ширине, M — остаток по времени в долях остатка того же 1D-расчёта
    const points = snapshots.flatMap((snap, s) => {
        const heatingEnd = s === 0 && lastSnapshot > 0, single = lastSnapshot === 0;
        const { X, Y } = remainders[s];
        // ошибка по толщине в конце нагрева — вся от сетки нагрева; в момент гибки — пришедшая из нагрева и набранная
        // в паузе; без паузы сетка одна
        const parts = (o) => (heatingEnd || single ? [o.X, o.X.map(() => 0)] : [o.XC, o.XP]);
        const keyH = heatingEnd || single ? "X" : "XC";
        // (меньше, чем в 1D, прогноз не бывает: на грубой сетке пробы ошибка бывает случайно мала)
        const perUnit = (values, base) => (base > 0 ? 1 / Math.min(base, maxOf(values) || base) : 0);
        const kH = perUnit(parts(snap.axis)[0], base1D[s][keyH]), kP = single ? 0 : perUnit(parts(snap.axis)[1], base1D[s].XP);
        const point = (kind, o, rx, ry, y, M, timeKey, target) => {
            const [XH, XP] = parts(o);
            return { kind, keyH, s, rx, ry, y, XH: Float64Array.from(XH, (v) => v * kH), XP: Float64Array.from(XP, (v) => v * kP), M: base1D[s][timeKey] > 0 ? M / base1D[s][timeKey] : 0, timeKey, target };
        };
        const { axis, zone, crit } = snap;
        const axisY = (p) => maxOf(p.axis.Y);
        const points = [point("axis", axis, X.axis, Y?.axis, axisY, maxOf(axis.M), "axis", limits.temperatureK)];
        if (limits.meanK > 0 && s === lastSnapshot) points.push(point("mean", axis, X.mean, Y?.mean, axisY, meanOverX(axis.x, axis.M), "mean", limits.meanK));
        if (limits.timeS > 0 && crit?.rateKps > 0) {
            points.push(point("critical", { X: [crit.axisX], XC: [crit.axisX], XP: [0] }, X.critical, Y?.critical, (p) => p.crit?.axisY ?? axisY(p), crit.M, "critical", heatingTimeLimitK(limits.timeS, crit.rateKps)));
        }
        if (Y && zone) {
            const withZone = { X: [...axis.X, zone.X], XC: [...axis.XC, zone.XC], XP: [...axis.XP, zone.XP] };
            points.push(point("zone", withZone, X.axis, Y.zone, (p) => Math.max(axisY(p), p.zone?.Y || 0), zone.M, "axis", limits.temperatureK));
        }
        return points;
    });
    const probedY = () => [...ys.runs.keys()].filter((k) => ys.runs.get(k)?.errorK > 0).sort((a, b) => a - b);
    // ошибка по ширине в точке при n интервалах
    const errorYTable = (nTo) => {
        const probed = probedY();
        return points.map((pt) => {
            const table = probed.map((k) => [k, pt.y(ys.runs.get(k).snapshots[pt.s])]);
            return Float64Array.from({ length: nTo + 1 }, (_, n) => (n < 1 ? 0 : powerLaw(table, n)));
        });
    };
    // остаток сеток в точке: ошибки 1D-расчёта от сеток нагрева и паузы, ошибка по ширине
    const errorXAt = (pt, e1D) => {
        let e = 0;
        for (let i = 0; i < pt.XH.length; i++) e = Math.max(e, pt.XH[i] * e1D[pt.keyH] + pt.XP[i] * e1D.XP);
        return e;
    };
    // остатки сеток по толщине (Nh, N) во всех точках; 0 — без ошибки этой сетки
    const restTableX = () => {
        // ошибки 1D-расчёта по числу интервалов — заранее: перебор спрашивает их тысячи раз
        const byIntervals = (map) => { const table = sortedTable(map); return Float64Array.from({ length: MAX_NODES_X }, (_, n) => (n ? powerLaw(table, n) : 0)); };
        const X = byIntervals(tables.X), XC = byIntervals(tables.XC), XP = byIntervals(tables.XP), known = [];
        return (Nh, N) => ((known[Nh] ??= [])[N] ??= Float64Array.from(points, (pt) => remainderAt(pt.rx, errorXAt(pt, { X: X[Nh], XC: XC[Nh], XP: XP[N] }))));
    };
    const restTableY = (nTo) => errorYTable(nTo).map((e, k) => e.map((v) => remainderAt(points[k].ry, v)));
    // Перебор сочетаний: число интервалов по ширине n, по толщине в паузе N и в нагреве Nh — самое дешёвое,
    // укладывающееся в цель. Отсечения не меняют выбор (отбрасывается только то, что не дешевле найденного): остатки
    // неотрицательны, поэтому допуск по времени только убывает при меньших Nh, а стоимость паузы растёт с N
    // start — прошлый выбор: его стоимость сразу отсекает почти весь перебор
    const solve = (nMax, start = null) => {
        let best = null;
        const restX = restTableX(), restY = ys ? restTableY(nMax) : null;
        const room = points.map((pt) => pt.target * (1 - PLAN_MARGIN));
        const curves = points.map((pt) => timeCurve(pt.s, pt.timeKey));
        // наибольший допуск по времени; 0 — цель недостижима. Nh = N = 0 — без ошибок по толщине
        const tolFor = (Nh, N, n) => {
            const rx = restX(Nh, N);
            let tol = Infinity;
            for (let k = 0; k < points.length; k++) {
                const ry = restY ? restY[k][n] : 0, left2 = room[k] * room[k] - rx[k] * rx[k] - ry * ry;
                if (!(left2 > 0)) return 0;
                if (points[k].M > 0) tol = Math.min(tol, curves[k].toleranceAt(Math.sqrt(left2) / points[k].M));
            }
            return tol;
        };
        const passAt = (n) => { const Ny = ys ? n + 1 + probes.outerY : 1; return (N) => picardPassCost((N + 1) * Ny, Math.min(N + 1, Ny)); };
        const costOf = (tol, Nh, N, pass) => stepCountFactor(probeTargetK, tol) * (stepsH0 * pass(Nh) + stepsP0 * pass(N));
        if (start) {
            const tol = tolFor(start.Nh, start.N, start.n);
            if (tol > 0 && Number.isFinite(tol)) best = { ...start, tol, cost: costOf(tol, start.Nh, start.N, passAt(start.n)) };
        }
        for (let n = ys ? nMin : 0; n <= (ys ? nMax : 0); n++) {
            const pass = passAt(n);
            const factorFloor = stepCountFactor(probeTargetK, tolFor(0, 0, n));
            for (let N = MIN_GRID_NODES_X; N < MAX_NODES_X; N++) {
                const pausePass = pass(N), NhMin = stepsP0 > 0 ? MIN_GRID_NODES_X : N;
                const passFloor = stepsH0 * pass(NhMin) + stepsP0 * pausePass;
                if (best && factorFloor * passFloor >= best.cost) break;
                for (let Nh = N; Nh >= NhMin; Nh--) {
                    const tol = tolFor(Nh, N, n);
                    if (!(tol > 0)) break;
                    if (!Number.isFinite(tol)) continue;
                    if (best && stepCountFactor(probeTargetK, tol) * passFloor >= best.cost) break;
                    const cost = costOf(tol, Nh, N, pass);
                    if (!best || cost < best.cost) best = { cost, N, Nh, n, tol };
                }
            }
        }
        return best;
    };
    const xGridFor = (N, Nh) => {
        const pause = curvatureCoordinatesX(probes.profile, N);
        const split = stepsP0 > 0 && Nh < N;
        return {
            coords: split ? curvatureCoordinatesX(probes.profile, Nh) : pause, pauseCoords: split ? pause : null, cpuUnits: 0,
            heatingTimeSeconds: probes.heatingTimeSeconds, heatingSteps: probes.heatingSteps, totalSteps: probes.totalSteps
        };
    };
    const nLimit = ys ? MAX_NODES_Y - 1 - probes.outerY : 0;
    const probeY = (n) => {
        const before = ys.cpu(), r = ys.probe(n);
        cpuUnits += ys.cpu() - before;
        return r;
    };
    // Прогноз по порядку верен до вдвое большего числа интервалов, чем у самой частой пробы (таков шаг между пробами);
    // выбор дальше проверяется пробой, поэтому перебор идёт ещё на одно удвоение
    const trustedY = () => (ys ? 2 * Math.max(...probedY()) : 0);
    const reachY = () => Math.min(nLimit, 2 * trustedY());
    let best = null;
    for (let check = 0; ; check++) {
        best = solve(reachY(), best);
        while (!best && ys && Math.max(...probedY()) < nLimit && probeY(reachY())) best = solve(reachY());
        if (!best) return null;
        if (check === MAX_PLAN_CHECKS) break;
        const { N, Nh, n, tol } = best;
        const known = checks.some((c) => N === c.N && Nh === c.Nh && Math.abs(tol / c.tol - 1) <= PLAN_MARGIN);
        if (n > trustedY()) { if (!probeY(n)) break; } else if (known) break;
        if (!known) {
            const grid = xGridFor(N, Nh), run = probes.run1D(grid.coords, grid.pauseCoords, tol);
            if (!run) break;
            checks.push(note(run, tol));
        }
    }
    cpuUnits += probes.cpuUnits;
    const chosen = ({ N, Nh, n }) => {
        const restY = ys ? restTableY(n) : null;
        return Array.from(restTableX()(Nh, N), (v, k) => combinedError(v, restY ? restY[k][n] : 0, 0));
    };
    // Разрешение плана: число узлов целое, и соседний выбор (на один узел или интервал меньше) меняет остаток
    const restK = chosen(best), coarserK = chosen({ N: Math.max(1, best.N - 1), Nh: Math.max(1, best.Nh - 1), n: Math.max(1, best.n - 1) });
    const resolutionK = maxOf(restK.map((v, k) => coarserK[k] - v));
    const errorX = maxOf(points.map((pt) => errorXAt(pt, { X: powerLaw(sortedTable(tables.X), best.Nh), XC: powerLaw(sortedTable(tables.XC), best.Nh), XP: powerLaw(sortedTable(tables.XP), best.N) })));
    const errorY = ys ? maxOf(errorYTable(best.n).map((e) => e[best.n])) : errorX;
    const curves = points.map((pt) => timeCurve(pt.s, pt.timeKey));
    const tolForLessRest = (tol, ratio) => Math.min(...curves.map((c) => c.toleranceAt(c.restAt(tol) / ratio)));
    // Тот же план с остатком, уменьшенным в ratio раз: узлы — по порядку схемы, допуск по времени —
    // по измеренной зависимости остатка от него
    const refined = (plan, { N, Nh, n }, ratio) => {
        const grow = (k, limit) => Math.min(limit, Math.ceil(k * Math.pow(ratio, 1 / SCHEME_ORDER)));
        const choice = { N: grow(N, MAX_NODES_X - 1), Nh: grow(Nh, MAX_NODES_X - 1), n: ys ? grow(n, nLimit) : n };
        const next = {
            ...plan,
            gridErrorXK: plan.gridErrorXK / ratio, gridErrorYK: plan.gridErrorYK / ratio, timeToleranceK: tolForLessRest(plan.timeToleranceK, ratio),
            zoneIntervalsY: ys ? choice.n : null,
            xGrid: xGridFor(choice.N, choice.Nh)
        };
        next.refine = (r) => refined(next, choice, r);
        return next;
    };
    const plan = {
        remainders, resolutionK, gridErrorXK: errorX, gridErrorYK: errorY, timeToleranceK: best.tol,
        zoneIntervalsY: ys ? best.n : null, xGrid: xGridFor(best.N, best.Nh),
        // проба по ширине и число узлов по ширине в плане — для прогноза нагрузки (прогресс)
        yRun: probes.run2D || null, nodesY: ys ? best.n + 1 + probes.outerY : 1,
        cpuUnits
    };
    plan.refine = (ratio) => refined(plan, best, ratio);
    return plan;
}

// Прогноз нагрузки основного расчёта по грубому расчёту подбора по ширине (для прогресса): та же
// сетка по ширине, проход итерации — по модели нагрузки, число шагов по времени — stepCountFactor;
// NyMain — узлов по ширине у основного расчёта
function predictMainCpuUnits(searchRun, nodesX, timeToleranceK, NyMain = searchRun.Ny) {
    const nodesSearch = Y_SEARCH_INTERVALS_X + 1, Ny = searchRun.Ny;
    const perStep = picardPassCost(nodesX * NyMain, Math.min(nodesX, NyMain)) / picardPassCost(nodesSearch * Ny, Math.min(nodesSearch, Ny));
    return searchRun.cpuUnits * perStep * stepCountFactor(Math.max(Y_SEARCH_TIME_TOLERANCE_K, timeToleranceK), timeToleranceK);
}

// Длина, на которую тепло растекается по листу за время timeS: L = √(a·t), мм
function lateralLengthMm(material, temperatureC, timeS) {
    const p = createMaterialModel(material).get(temperatureC, temperatureC);
    return 1000 * Math.sqrt(p.k / (p.density * p.cp) * timeS);
}

// Закон густоты узлов по ширине (доля от густоты над проёмом): столько узлов, сколько столбец значит для
// результата. Температура меняется по ширине из-за края проёма (y = a); на расстоянии d₁ от него изменение
// к концу расчёта ослаблено как exp(−d₁²/4L²). Ошибка столбца доходит до выходных точек (ось, граница зоны
// гибки — не дальше конца зоны нагрева Z) ослабленной функцией Грина: exp(−d₂²/4L²), d₂ = y − Z. Ошибка
// шага ∝ h², при заданной общей ошибке узлов меньше всего при густоте ∝ (вклад)^⅓:
//   ρ(y) = exp(−(d₁² + d₂²)/12L²)
// Над проёмом (y ≤ a) — равномерно: путь «край проёма → столбец → ось» там одной длины. L — за всё время до
// последнего результата (нагрев и пауза)
function gridDensityY(machine, lengthMm) {
    const zoneEndMm = getHeatedZoneEndMm(machine);
    const slotEndMm = Math.max(...machine.heaters.map((h) => getConvectionZone(h).halfWidthMm));
    return (y) => {
        const d1 = Math.max(0, y - slotEndMm), d2 = Math.max(0, y - zoneEndMm);
        return Math.exp(-(d1 * d1 + d2 * d2) / (12 * lengthMm * lengthMm));
    };
}

// Сетка по готовым координатам узлов Y (шаги, половинные ячейки, обратные интервалы)
// Температура посередине толщины (x = h/2) в столбце j — кубическая интерполяция Лагранжа по 4
// ближайшим узлам сетки по толщине (поле T — [i·Ny + j])
export function midThicknessAt(T, xs, Nx, Ny) {
    const xq = xs[Nx - 1] / 2;
    let k = 0;
    while (k < Nx - 2 && xs[k + 1] < xq) k++;
    const lo = Math.max(0, Math.min(Nx - 4, k - 1));
    const nodes = [];
    for (let m = lo; m < Math.min(Nx, lo + 4); m++) nodes.push(m);
    const w = nodes.map((a) => nodes.reduce((p, b) => (b === a ? p : p * (xq - xs[b]) / (xs[a] - xs[b])), 1));
    return (j) => nodes.reduce((acc, a, m) => acc + w[m] * T[a * Ny + j], 0);
}

function gridFromCoordinatesY(coords) {
    const nodeCount = coords.length;
    const y = Float64Array.from(coords);
    const dy = new Float64Array(nodeCount - 1);
    const dyHat = new Float64Array(nodeCount);
    for (let j = 0; j < nodeCount - 1; j++) dy[j] = Math.max(MIN_GEOMETRIC_STEP_MM, y[j + 1] - y[j]);
    dyHat[0] = 0.5 * dy[0];
    for (let j = 1; j < nodeCount - 1; j++) dyHat[j] = 0.5 * (dy[j - 1] + dy[j]);
    dyHat[nodeCount - 1] = 0.5 * dy[nodeCount - 2];
    const invDyH = new Float64Array(nodeCount);
    const invDyL = new Float64Array(nodeCount);
    const invDyR = new Float64Array(nodeCount);
    for (let j = 0; j < nodeCount; j++) {
        invDyH[j] = 1000.0 / dyHat[j];
        if (j > 0) invDyL[j] = 1000.0 / dy[j - 1];
        if (j < nodeCount - 1) invDyR[j] = 1000.0 / dy[j];
    }
    return { y, dy, dyHat, invDyH, invDyL, invDyR, nodeCount };
}

// Накопленная густота узлов на [0, Z]
function zoneDensityY(zoneEndMm, density) {
    const steps = 4096, h = zoneEndMm / steps;
    const cumulative = new Float64Array(steps + 1);
    let prev = density(0);
    for (let i = 1; i <= steps; i++) {
        const cur = density(i * h);
        cumulative[i] = cumulative[i - 1] + 0.5 * (prev + cur) * h;
        prev = cur;
    }
    return { steps, h, cumulative };
}

// Наименьшее число интервалов зоны, при котором шаг над проёмом не больше ⅔ длины бокового растекания тепла
// L = √(a·t) за время нагрева (RECONSTRUCTION_ERROR_SHARE)
function resolvingZoneIntervals(material, machine, temperatureC, heatingTimeS, pauseTimeS) {
    const maxStepMm = 4 / 3 * Math.sqrt(RECONSTRUCTION_ERROR_SHARE) * lateralLengthMm(material, temperatureC, heatingTimeS);
    const density = gridDensityY(machine, lateralLengthMm(material, temperatureC, heatingTimeS + pauseTimeS));
    const { steps, cumulative } = zoneDensityY(getHeatedZoneEndMm(machine), density);
    return Math.max(MIN_RESULT_ZONE_INTERVALS_Y, Math.ceil(cumulative[steps] / maxStepMm));
}

// Сетка по ширине: узлы зоны нагрева [0, Z] — на интервал приходится одинаковая накопленная густота (intervals
// интервалов) — и шаг внешних столбцов за ней по тому же закону. Шаг не больше L: реже температура по
// ширине уже не прослеживается, а область росла бы рывками
function buildGridPlanY(machine, intervals, lengthMm) {
    const zoneEndMm = getHeatedZoneEndMm(machine);
    const density = gridDensityY(machine, lengthMm);
    const { steps, h, cumulative } = zoneDensityY(zoneEndMm, density);
    const intervalsReal = Math.max(MIN_ZONE_INTERVALS_Y, intervals);
    const perInterval = cumulative[steps] / intervalsReal;
    const fullNodes = Math.max(MIN_ZONE_INTERVALS_Y - 1, Math.floor(intervalsReal - 0.5));
    const inner = [0];
    let k = 0;
    for (let n = 1; n <= fullNodes; n++) {
        const target = perInterval * n;
        while (k < steps && cumulative[k + 1] < target) k++;
        const c0 = cumulative[k], c1 = cumulative[Math.min(steps, k + 1)];
        inner.push((k + (c1 > c0 ? (target - c0) / (c1 - c0) : 0)) * h);
    }
    inner.push(zoneEndMm);
    const nextOuterMm = (y) => y + Math.min(lengthMm, perInterval / density(y));
    return { zoneEndMm, inner, nextOuterMm };
}

// y — положение столбца по ширине (граничные условия в этой точке); по умолчанию ось
function create1DStubGridY(y = 0) {
    return {
        y: new Float64Array([y]),
        dy: new Float64Array([0.0]),
        dyHat: new Float64Array([0.0]),
        invDyH: new Float64Array([1000.0 / 0.001]),
        invDyL: new Float64Array([0.0]),
        invDyR: new Float64Array([0.0]),
        nodeCount: 1
    };
}
// ============================================================================
// 4. МОДЕЛЬ МАТЕРИАЛА И ГРАНИЧНЫХ УСЛОВИЙ
// ============================================================================
// Кубическая интерполяция по ширине через 4 сечения вокруг интервала [y_j, y_j+1], с зеркалом через ось
// y = 0 (поле симметрично): ys — координаты, cols — индексы сечений
function cubicStencilY(y, j) {
    const n = y.length;
    let s0 = j - 1;
    if (s0 + 3 > n - 1) s0 = n - 4;
    const ys = new Float64Array(4), cols = new Int32Array(4);
    for (let m = 0; m < 4; m++) {
        const k = s0 + m;
        ys[m] = k < 0 ? -y[-k] : y[k];
        cols[m] = Math.abs(k);
    }
    return { ys, cols };
}

// Веса производной интерполяции Лагранжа по узлам nodes в точке at
function lagrangeDerivWeights(nodes, at) {
    const n = nodes.length, d = new Float64Array(n);
    for (let a = 0; a < n; a++) {
        let sum = 0;
        for (let b = 0; b < n; b++) {
            if (b === a) continue;
            let prod = 1 / (nodes[a] - nodes[b]);
            for (let c = 0; c < n; c++) if (c !== a && c !== b) prod *= (at - nodes[c]) / (nodes[a] - nodes[c]);
            sum += prod;
        }
        d[a] = sum;
    }
    return d;
}

// Последний шаг интервала фиксированной длины — просто остаток. Тогда ошибка в конце интервала
// меняется с параметрами непрерывно: число шагов меняется, когда лишний шаг стремится к нулю.
// При делении остатка поровну конец интервала проходился то одним длинным шагом, то двумя
// короткими, и ошибка в момент гибки скачком менялась вдвое
function fitStepToIntervalEnd(dt, remaining) {
    return Math.min(dt, remaining);
}

function getDynamicHeaterTempK(heater, ambT, timeSeconds) {
    // 1. Сначала вычисляем базовую (среднюю) температуру самого ТЭНа
    let effectiveTempC = ambT + heater.heaterTemperatureFactor * (heater.regulatorTemperatureC - ambT);
    const pid = heater.pid;

    // 2. Прибавляем колебания напрямую к температуре ТЭНа без масштабирования
    if (pid && pid.amplitudeC > 0 && pid.periodSeconds > 0) {
        const omega = (2.0 * Math.PI) / pid.periodSeconds;
        const phaseSec = pid.phaseSeconds || 0.0;
        const rawSin = Math.sin(omega * (timeSeconds + phaseSec));

        // Параметр кривизны: 0 -> синусоида, 1 -> прямые линии
        const shape = clamp(pid.shape ?? 0.0, -0.99, 1.0);
        let wave;

        if (Math.abs(shape) < 1e-4) {
            wave = rawSin;
        } else if (shape >= 0.9999) {
            wave = (2.0 / Math.PI) * Math.asin(rawSin);
        } else {
            wave = Math.asin(shape * rawSin) / Math.asin(shape);
        }

        effectiveTempC += pid.amplitudeC * wave;
    }

    return toKelvin(effectiveTempC);
}

// Кривая температуры ТЭНа за нагрев для графика — прямо по формуле регулятора, а не по шагам
// расчёта (шаг по времени бывает в несколько секунд — пики колебаний срезались бы по-разному).
// Узлы: равномерно, не реже POINTS_PER_HEATER_PERIOD на период, плюс точные моменты экстремумов
const POINTS_PER_HEATER_PERIOD = 64;
function heaterCurveC(heater, ambT, tEnd) {
    const pid = heater.pid;
    const oscillates = pid && pid.amplitudeC > 0 && pid.periodSeconds > 0;
    const step = oscillates ? Math.min(1, pid.periodSeconds / POINTS_PER_HEATER_PERIOD) : tEnd;
    const times = [];
    for (let k = 0, n = Math.max(1, Math.ceil(tEnd / step)); k <= n; k++) times.push(Math.min(tEnd, k * step));
    if (oscillates) {
        // sin(ω(t + φ)) = ±1  ⇔  t = P/4 − φ + k·P/2
        const half = pid.periodSeconds / 2;
        let t0 = pid.periodSeconds / 4 - (pid.phaseSeconds || 0);
        t0 -= Math.floor(t0 / half) * half;
        for (let t = t0; t < tEnd; t += half) times.push(t);
        times.sort((a, b) => a - b);
    }
    const points = [];
    for (const t of times) {
        if (points.length && t - points[points.length - 1][0] < 1e-6) continue;
        points.push([t, getDynamicHeaterTempK(heater, ambT, t) - 273.15]);
    }
    return points;
}

function getExcessEnthalpy(t, tg, jumpFactor, width, baseCp) {
    const halfWidth = width / 2;
    const tStart = tg - halfWidth;
    const tEnd = tg + halfWidth;
    const deltaCpMax = baseCp * (jumpFactor - 1.0);
    if (t <= tStart) return 0.0;
    if (t >= tEnd) return deltaCpMax * (t - (tStart + tEnd) / 2.0);
    return (deltaCpMax / (2.0 * width)) * (t - tStart) * (t - tStart);
}
function createMaterialModel(material) {
    if (!material || typeof material !== "object") return null;
    const tg = material.glassTransitionTemp;
    const jumpFactor = material.tgSpecificHeatJumpFactor;
    const width = material.tgTransitionWidthC;
    const isFnDensity = typeof material.density === "function";
    const isFnThermalConductivity = typeof material.thermalConductivity === "function";
    const isFnSpecificHeat = typeof material.specificHeat === "function";
    const matDensity = material.density;
    const matThermalConductivity = material.thermalConductivity;
    const matSpecificHeat = material.specificHeat;

    const outProps = { density: 0, k: 0, cp: 0 };

    return {
        constant: false,
        properties: null,
        get: (temperatureC, oldTemperatureC = null) => {
            const baseCp = isFnSpecificHeat ? matSpecificHeat(temperatureC) : matSpecificHeat;
            let cp = baseCp;
            if (oldTemperatureC !== null && Math.abs(temperatureC - oldTemperatureC) > 1e-4) {
                const hOld = getExcessEnthalpy(oldTemperatureC, tg, jumpFactor, width, baseCp);
                const hNew = getExcessEnthalpy(temperatureC, tg, jumpFactor, width, baseCp);
                cp = baseCp + (hNew - hOld) / (temperatureC - oldTemperatureC);
            } else {
                const halfWidth = width / 2;
                const tStart = tg - halfWidth;
                const tEnd = tg + halfWidth;
                if (temperatureC > tStart && temperatureC <= tEnd) {
                    cp = baseCp + ((baseCp * jumpFactor - baseCp) / width) * (temperatureC - tStart);
                } else if (temperatureC > tEnd) {
                    cp = baseCp * jumpFactor;
                }
            }
            outProps.density = isFnDensity ? matDensity(temperatureC) : matDensity;
            outProps.k = isFnThermalConductivity ? matThermalConductivity(temperatureC) : matThermalConductivity;
            outProps.cp = cp;
            return outProps;
        }
    };
}

// ============================================================================
// ГЕОМЕТРИЯ КОРОБА И ДОЛИ ИЗЛУЧЕНИЯ (справочник Box profiles, heater.box)
// ============================================================================
// Сечение короба: y — по ширине от оси щели, x — вверх в короб от уровня концов губок; лист — на x = −h
// (h — boxOpeningDistanceMm). Стенка — ломаная половины сечения (wallContour, [[y, x], …]) от конца губки
// (первая точка, x = 0); вторая половина — зеркальная. Стенка без толщины: какой стороной отрезок обращён
// к точке листа, определяется по ходу луча. ТЭН — овал по оси щели: ширина w, высота H (концы — полукруги
// радиуса w/2), низ — на x = heaterOffsetMm.
function getHeaterGeometry(heater) {
    const box = heater.box;
    const contour = box.wallContour.map(([y, x]) => [Number(y), Number(x)]);
    const w = box.heaterWidthMm, H = Math.max(box.heaterHeightMm, box.heaterWidthMm), r = w / 2;
    return {
        distanceMm: heater.boxOpeningDistanceMm,
        widthMm: 2 * contour[0][0],            // щель — между концами губок
        contour,
        heaterR: r,
        heaterX0: box.heaterOffsetMm + r,      // центры полукругов овала
        heaterX1: box.heaterOffsetMm + H - r,
        wallBrightness: clamp(Number.isFinite(box.wallBrightness) ? box.wallBrightness : 0, 0, 1),
        key: JSON.stringify([heater.boxOpeningDistanceMm, contour, w, H, box.heaterOffsetMm])
    };
}

// Доли полусферы точки листа (2D, лучи по углу φ от нормали, вес ½·cos φ dφ): что луч встречает первым —
// ТЭН, стенку изнутри (луч прошёл через щель), наружную грань профиля или ничего (окружение).
// Между «событиями» — направлениями на вершины контура и касательными к ТЭНу — первое препятствие не
// меняется, поэтому сумма ½·(sin φ₂ − sin φ₁) по таким интервалам точна (метод натянутых нитей Хоттеля
// в общем виде). Возвращает y → [F_ТЭН, F_стенки, F_наружн.]
const radiationFractionsCache = new Map();
const FRACTIONS_MEMO_LIMIT = 200000;   // точек на геометрию (предохранитель памяти)
function radiationFractions(geometry) {
    if (radiationFractionsCache.has(geometry.key)) return radiationFractionsCache.get(geometry.key);
    const h = geometry.distanceMm, a = geometry.widthMm / 2;
    const half = geometry.contour;
    const points = [...half, ...half.map(([y, x]) => [-y, x])];
    const segments = [];
    for (let i = 0; i + 1 < half.length; i++) {
        for (const s of [1, -1]) segments.push([s * half[i][0], half[i][1], s * (half[i + 1][0] - half[i][0]), half[i + 1][1] - half[i][1]]);
    }
    const r = geometry.heaterR, x0 = geometry.heaterX0, x1 = geometry.heaterX1;
    const centers = x1 > x0 ? [x0, x1] : [x0];
    const EPS = 1e-9;
    const nSeg = segments.length;
    const segPY = Float64Array.from(segments, (q) => q[0]), segPX = Float64Array.from(segments, (q) => q[1]);
    const segEY = Float64Array.from(segments, (q) => q[2]), segEX = Float64Array.from(segments, (q) => q[3]);
    const ptY = Float64Array.from(points, (q) => q[0]), ptX = Float64Array.from(points, (q) => q[1]);
    const ev = new Float64Array(2 + points.length + 2 * centers.length);
    const out = [0, 0, 0];
    // Первое пересечение луча (oy, −h) + t·(s, c) с ТЭНом (tH) и со стенкой (tW): out[0], out[1]
    const firstHit = (oy, s, c) => {
        let tH = Infinity;
        for (let k = 0; k < centers.length; k++) {
            const px = -h - centers[k];                 // O − C = (oy, px)
            const bq = s * oy + c * px, disc = bq * bq - (oy * oy + px * px - r * r);
            if (disc >= 0) { const t = -bq - Math.sqrt(disc); if (t > EPS && t < tH) tH = t; }
        }
        if (Math.abs(s) > EPS) {
            for (let side = -1; side <= 1; side += 2) {
                const t = (side * r - oy) / s, x = -h + t * c;
                if (t > EPS && x >= x0 && x <= x1 && t < tH) tH = t;
            }
        }
        let tW = Infinity;
        for (let k = 0; k < nSeg; k++) {
            const ey = segEY[k], ex = segEX[k], den = s * ex - c * ey;
            if (den > -EPS && den < EPS) continue;
            const dy = segPY[k] - oy, dx = segPX[k] + h;
            const t = (dy * ex - dx * ey) / den;
            if (!(t > EPS && t < tW)) continue;
            const u = (dy * c - dx * s) / den;
            if (u >= -EPS && u <= 1 + EPS) tW = t;
        }
        out[0] = tH; out[1] = tW;
    };
    const HALF_PI = Math.PI / 2;
    const fn = (y) => {
        let n = 0;
        ev[n++] = -HALF_PI; ev[n++] = HALF_PI;
        for (let k = 0; k < ptY.length; k++) ev[n++] = Math.atan2(ptY[k] - y, ptX[k] + h);
        for (let k = 0; k < centers.length; k++) {
            const d = Math.hypot(y, centers[k] + h);
            if (d > r) { const c0 = Math.atan2(-y, centers[k] + h), dh = Math.asin(r / d); ev[n++] = c0 - dh; ev[n++] = c0 + dh; }
        }
        for (let i = 1; i < n; i++) {               // вставками: событий немного
            const v = ev[i]; let k = i - 1;
            while (k >= 0 && ev[k] > v) { ev[k + 1] = ev[k]; k--; }
            ev[k + 1] = v;
        }
        let fH = 0, fW = 0, fO = 0;
        for (let k = 0; k + 1 < n; k++) {
            const lo = Math.max(ev[k], -HALF_PI), hi = Math.min(ev[k + 1], HALF_PI);
            if (hi - lo < 1e-12) continue;
            const mid = 0.5 * (lo + hi), s = Math.sin(mid), c = Math.cos(mid);
            firstHit(y, s, c);
            const tH = out[0], tW = out[1];
            if (tH === Infinity && tW === Infinity) continue;
            const weight = 0.5 * (Math.sin(hi) - Math.sin(lo));
            if (tH < tW) { fH += weight; continue; }
            // внутрь короба можно попасть только через щель: луч пересёк x = 0 между концами губок раньше стенки
            const tSlot = h / c, ySlot = y + tSlot * s;
            if (Math.abs(ySlot) < a && tSlot < tW) fW += weight; else fO += weight;
        }
        return [fH, fW, fO];
    };
    // Одни и те же точки (узлы, точки квадратуры) запрашиваются многократно: граничные условия
    // строятся заново при каждом подборе сеток, и в одной точке нужны сразу несколько долей
    const memo = new Map();
    const memoFn = (y) => {
        let v = memo.get(y);
        if (v === undefined) {
            if (memo.size >= FRACTIONS_MEMO_LIMIT) memo.clear();
            v = fn(y);
            memo.set(y, v);
        }
        return v;
    };
    radiationFractionsCache.set(geometry.key, memoFn);
    return memoFn;
}
// Доля полусферы, занятая щелью (ТЭН + стенки, видимые через неё)
function makeBoxViewFactor(geometry) {
    const fr = radiationFractions(geometry);
    return (y) => { const f = fr(y); return f[0] + f[1]; };
}
// Коэффициент обмена с ТЭНом и стенками в щели: F = F_ТЭН + c·F_стенки (c — яркость стенок относительно
// ТЭНа: отражённое излучение ТЭНа и собственное излучение нагретого алюминия)
function makeExchangeFactor(geometry) {
    const fr = radiationFractions(geometry), c = geometry.wallBrightness;
    return (y) => { const f = fr(y); return f[0] + c * f[1]; };
}
// Физический предел множителя radiationGain G. Короб не может излучать больше абсолютно чёрного тела с
// температурой ТЭНа, занимающего всю щель: G·ε_eff·F ≤ ε_s·F_щели в каждой точке листа (F — коэффициент
// обмена), т.е. G ≤ ε_s/ε_eff · min_y (F_щели/F)
// Точки листа — под равными углами от вертикали под серединой щели: так они охватывают лист любой ширины
const GAIN_LIMIT_SCAN_ANGLES = 3000;
const gainLimitCache = new Map();
function radiationGainLimit(heater, epsS) {
    const geometry = getHeaterGeometry(heater);
    const epsH = heater.box.heaterEmissivity;
    const key = JSON.stringify([geometry.key, geometry.wallBrightness, epsH, epsS]);
    if (gainLimitCache.has(key)) return gainLimitCache.get(key);
    const epsEff = (epsH * epsS) / (epsH + epsS - epsH * epsS);
    const box = makeBoxViewFactor(geometry), view = makeExchangeFactor(geometry);
    const f0 = view(0);
    let minRatio = Infinity;
    for (let k = 0; k < GAIN_LIMIT_SCAN_ANGLES; k++) {
        const y = geometry.distanceMm * Math.tan(0.5 * Math.PI * k / GAIN_LIMIT_SCAN_ANGLES);
        const f = view(y);
        if (f > 1e-6 * f0) minRatio = Math.min(minRatio, box(y) / f);
    }
    const limit = (epsS / epsEff) * Math.min(1 / 1e-9, minRatio);
    gainLimitCache.set(key, limit);
    return limit;
}
// Изломы долей излучения по ширине (для интегрирования по ячейкам): там, где точка листа на одной прямой
// с двумя вершинами контура (вершина заслоняет вершину) или на касательной из вершины к ТЭНу, и у боковых
// сторон овала. Находятся точно — пересечением этих прямых с листом; лишние точки разбиения не вредят
const viewFactorKinksCache = new Map();
function viewFactorKinks(geometry) {
    if (!viewFactorKinksCache.has(geometry.key)) viewFactorKinksCache.set(geometry.key, findViewFactorKinks(geometry));
    return viewFactorKinksCache.get(geometry.key);
}
function findViewFactorKinks(geometry) {
    const h = geometry.distanceMm, half = geometry.contour;
    const points = [...half, ...half.map(([y, x]) => [-y, x])];
    const r = geometry.heaterR;
    const centers = geometry.heaterX1 > geometry.heaterX0 ? [geometry.heaterX0, geometry.heaterX1] : [geometry.heaterX0];
    const kinks = [];
    // прямая через (py, px) с направлением (dy, dx) — где пересекает лист x = −h
    const onSheet = (py, px, dy, dx) => {
        if (Math.abs(dx) < 1e-12) return;
        const y = py + (-h - px) * dy / dx;
        if (y >= 0) kinks.push(y);
    };
    for (let i = 0; i < points.length; i++) {
        for (let k = i + 1; k < points.length; k++) {
            onSheet(points[i][0], points[i][1], points[k][0] - points[i][0], points[k][1] - points[i][1]);
        }
        for (const xc of centers) {
            const vy = -points[i][0], vx = xc - points[i][1], d = Math.hypot(vy, vx);
            if (d <= r) continue;
            const th = Math.atan2(vy, vx), dh = Math.asin(r / d);
            for (const ang of [th - dh, th + dh]) onSheet(points[i][0], points[i][1], Math.sin(ang), Math.cos(ang));
        }
    }
    kinks.push(r);
    const sorted = kinks.sort((p, q) => p - q);
    return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] > 1e-9);
}
// Зона горячего воздуха у проёма: половина ширины проёма короба + переход, зависящий от зазора h
function getConvectionZone(heater) {
    const { widthMm, distanceMm } = getHeaterGeometry(heater);
    const halfWidthMm = widthMm / 2;
    return { halfWidthMm, transitionEndMm: halfWidthMm + heater.convectionTransitionFactor * distanceMm };
}
function smoothStepCosine(value, start, end) {
    if (value <= start) return 1;
    if (value >= end) return 0;
    const s = (value - start) / (end - start);
    return 0.5 * (1 + Math.cos(Math.PI * s));
}
// ============================================================================
// 5. РЕШАТЕЛЬ ЛЕНТОЧНЫХ СЛАУ (LU-РАЗЛОЖЕНИЕ С ПОДСЧЕТОМ НЕВЯЗКИ)
// ============================================================================
// LU-разложение ленточной матрицы на месте (без выбора ведущего элемента: матрица с диагональным преобладанием)
function factorBandMatrix(A, N, bandWidth, precalc) {
    const abRowStride = bandWidth * 2 + 1;
    const lead = bandWidth;
    const strideU = abRowStride - 1;
    const { iMin: iMinArr, iMax: iMaxArr, kMinI: kMinIArr, kMinJ: kMinJArr } = precalc;
// 1. LU-факторизация
    for (let j = 0; j < N; j++) {
        const iMin = iMinArr[j];
        const iMax = iMaxArr[j];
        const kMinJ = kMinJArr[j];
        const diagIdx = j * abRowStride + lead;
// Верхняя треугольная матрица U
        for (let i = iMin; i <= j; i++) {
            const iStride = i * abRowStride;
            const targetIdx = iStride + lead + j - i;
            let sum = A[targetIdx];
            const kMinI = kMinIArr[i];
            let k = kMinI > kMinJ ? kMinI : kMinJ;
            for (; k < i - 3; k += 4) {
                const aIdx = iStride + lead - i + k;
                const bIdx = k * abRowStride + lead + j - k;
                sum -= A[aIdx] * A[bIdx];
                sum -= A[aIdx + 1] * A[bIdx + strideU];
                sum -= A[aIdx + 2] * A[bIdx + strideU * 2];
                sum -= A[aIdx + 3] * A[bIdx + strideU * 3];
            }
            for (; k < i; k++) {
                sum -= A[iStride + lead + k - i] * A[k * abRowStride + lead + j - k];
            }
            A[targetIdx] = sum;
        }
        const diagVal = A[diagIdx];
        if (!Number.isFinite(diagVal) || diagVal === 0) return false;
// Нижняя треугольная матрица L
        for (let i = j + 1; i <= iMax; i++) {
            const iStride = i * abRowStride;
            const targetIdx = iStride + lead + j - i;
            let sum = A[targetIdx];
            const kMinI = kMinIArr[i];
            let k = kMinI > kMinJ ? kMinI : kMinJ;
            for (; k < j - 3; k += 4) {
                const aIdx = iStride + lead - i + k;
                const bIdx = k * abRowStride + lead + j - k;
                sum -= A[aIdx] * A[bIdx];
                sum -= A[aIdx + 1] * A[bIdx + strideU];
                sum -= A[aIdx + 2] * A[bIdx + strideU * 2];
                sum -= A[aIdx + 3] * A[bIdx + strideU * 3];
            }
            for (; k < j; k++) {
                sum -= A[iStride + lead + k - i] * A[k * abRowStride + lead + j - k];
            }
            A[targetIdx] = sum / diagVal;
        }
    }
    return true;
}
// Решение LU·solution = rhs по готовому разложению
function substituteBandMatrix(A, N, bandWidth, rhs, solution, precalc) {
    const abRowStride = bandWidth * 2 + 1;
    const lead = bandWidth;
    const { jMin: jMinArr, jMax: jMaxArr } = precalc;
// 2. Прямая подстановка (Ly = r)
    for (let i = 0; i < N; i++) {
        let sum = rhs[i];
        const baseIdx = i * abRowStride + lead - i;
        let j = jMinArr[i];
        for (; j < i - 3; j += 4) {
            sum -= A[baseIdx + j] * solution[j];
            sum -= A[baseIdx + j + 1] * solution[j + 1];
            sum -= A[baseIdx + j + 2] * solution[j + 2];
            sum -= A[baseIdx + j + 3] * solution[j + 3];
        }
        for (; j < i; j++) {
            sum -= A[baseIdx + j] * solution[j];
        }
        solution[i] = sum;
    }
// 3. Обратная подстановка (Ux = y)
    for (let i = N - 1; i >= 0; i--) {
        let sum = solution[i];
        const iStride = i * abRowStride;
        const baseIdx = iStride + lead - i;
        let j = i + 1;
        const jMax = jMaxArr[i];
        for (; j <= jMax - 3; j += 4) {
            sum -= A[baseIdx + j] * solution[j];
            sum -= A[baseIdx + j + 1] * solution[j + 1];
            sum -= A[baseIdx + j + 2] * solution[j + 2];
            sum -= A[baseIdx + j + 3] * solution[j + 3];
        }
        for (; j <= jMax; j++) {
            sum -= A[baseIdx + j] * solution[j];
        }
        const diagVal = A[iStride + lead];
        if (!Number.isFinite(diagVal) || diagVal === 0) return false;
        solution[i] = sum / diagVal;
    }
    return true;
}
// Относительная невязка ||b − A·x|| / (||A||·||x|| + ||b||) по исходной 5-точечной матрице
function computeBandResidual(N, strideX, strideY, r, x, origDiag, residualOut) {
    if (origDiag && residualOut) {
        let maxRes = 0.0;
        let maxNormA = 0.0;
        let maxNormX = 0.0;
        let maxNormB = 0.0;
        for (let idx = 0; idx < N; idx++) {
            const xVal = x[idx];
            const absX = Math.abs(xVal);
            if (absX > maxNormX) maxNormX = absX;
            const bVal = r[idx];
            const absB = Math.abs(bVal);
            if (absB > maxNormB) maxNormB = absB;
            const c = origDiag.c[idx];
            const w = origDiag.w[idx];
            const e = origDiag.e[idx];
            const n = origDiag.n[idx];
            const s = origDiag.s[idx];
            const rowNormA = Math.abs(c) + Math.abs(w) + Math.abs(e) + Math.abs(n) + Math.abs(s);
            if (rowNormA > maxNormA) maxNormA = rowNormA;
            let ax = c * xVal;
            if (w !== 0) ax += w * x[idx - strideY];
            if (e !== 0) ax += e * x[idx + strideY];
            if (n !== 0) ax += n * x[idx - strideX];
            if (s !== 0) ax += s * x[idx + strideX];
            const res = Math.abs(bVal - ax);
            if (res > maxRes) maxRes = res;
        }
        const denom = maxNormA * maxNormX + maxNormB;
        residualOut.value = denom > 0 ? (maxRes / denom) : 0.0;
    }
}
// ============================================================================
// 6. ВСПОМОГАТЕЛЬНЫЕ ФАБРИКИ ДЛЯ СИМУЛЯЦИИ
// ============================================================================
// Последняя ошибка расчёта: если подбор сеток не удался из-за пробного расчёта (например, цель не
// достигается за maxTimeSeconds), пользователь видит её причину, а не «подбор не удался»
// code и params — для интерфейса: он показывает сообщение на своём языке (см. modelMessage.js); message — для журналов
let lastSimulationError = null;
const makeError = (message, extra = {}, { code = "unstable", params } = {}) => ({
    status: (lastSimulationError = { type: "error", message, code, params }),
    heatingTimeSeconds: 0,
    coolingTimeSeconds: 0,
    calculationTimeMs: 0,
    reachedTarget: false,
    stoppedByMaxTemperature: false,
    temperatureProfile: null,
    accuracyMetrics: null,
    ...extra
});
function resolveSimulationConfig(simulation) {
    const rawMode = simulation?.accuracyMode;
    const isStringMode = typeof rawMode === "string";
    let mode = isStringMode ? rawMode : (rawMode ? "custom" : "optimal");
    if (isStringMode && !ACCURACY_MODES.includes(mode)) mode = "optimal";
    const am = isStringMode ? null : rawMode;
    // общая цель (режим или errorTargetK) — части делит модель; иначе части заданы (расчёты подбора)
    const errorTargetK = mode !== "custom" ? ACCURACY_TOLERANCES[mode].temperatureK : (am?.errorTargetK ?? null);
    const part = (key) => (errorTargetK != null ? errorTargetK : am[key]);
    const timeToleranceK = part("timeToleranceK");
    return {
        mode,
        errorTargetK,
        heatingTimeToleranceS: mode !== "custom" ? ACCURACY_TOLERANCES[mode].heatingTimeS : (am?.heatingTimeToleranceS ?? null),
        gridErrorXK: part("gridErrorXK"),
        gridErrorYK: part("gridErrorYK"),
        timeToleranceK,
        // только для расчётов подбора сетки: свой допуск на нагрев (без него — общий)
        heatingTimeToleranceK: am?.heatingTimeToleranceK ?? timeToleranceK,
        is1D: simulation.oneDimensional === true
    };
}
function precomputeSolverIndices(size2D, bandWidth) {
    // Границы ленты: нижняя (max(0, idx − bw)) и верхняя (min(N − 1, idx + bw)) общие для всех циклов LU
    const lo = new Int32Array(size2D);
    const hi = new Int32Array(size2D);
    for (let idx = 0; idx < size2D; idx++) {
        lo[idx] = idx - bandWidth < 0 ? 0 : idx - bandWidth;
        hi[idx] = idx + bandWidth > size2D - 1 ? size2D - 1 : idx + bandWidth;
    }
    return { iMin: lo, kMinJ: lo, kMinI: lo, jMin: lo, iMax: hi, jMax: hi };
}
// Обмен точки листа с окружением и наружными гранями профиля: coef(y) = A + B, coefK4(y) = A·T_окр⁴ + B·T_p⁴.
// Температура профиля в установившемся режиме: T_p = T_возд + β·(T̄_ТЭН − T_возд), T̄_ТЭН — средняя за цикл
// регулятора (массивный профиль колебания не повторяет); β не задан — профиль при температуре воздуха.
// ε_eff,p — две серые поверхности (как для ТЭНа)
function makeEnvironmentExchange(heater, geometry, epsS, airC, radiationC) {
    const box = heater.box;
    const meanHeaterC = airC + heater.heaterTemperatureFactor * (heater.regulatorTemperatureC - airC);
    const beta = Number.isFinite(box.profileHeating) ? box.profileHeating : 0;
    const profileK4 = Math.pow(toKelvin(airC + beta * (meanHeaterC - airC)), 4);
    const surroundingsK4 = Math.pow(toKelvin(radiationC), 4);
    const epsP = box.profileEmissivity;
    const epsEffP = (epsP * epsS) / (epsP + epsS - epsP * epsS);
    const fr = radiationFractions(geometry);
    const parts = (y) => {
        const f = fr(y);
        return [epsS * SIGMA * Math.max(0, 1 - f[0] - f[1] - f[2]), epsEffP * SIGMA * f[2]];
    };
    return {
        coef: (y) => { const [A, B] = parts(y); return A + B; },
        coefK4: (y) => { const [A, B] = parts(y); return A * surroundingsK4 + B * profileK4; }
    };
}
// Среднее функции fn по отрезку [a, b]: отрезок делится в изломах (kinks, по возрастанию), на каждой части —
// квадратура Гаусса по 4 точкам (точна для гладких участков с запасом)
const GAUSS4 = [[-0.8611363115940526, 0.3478548451374538], [-0.3399810435848563, 0.6521451548625461], [0.3399810435848563, 0.6521451548625461], [0.8611363115940526, 0.3478548451374538]];
function cellAverage(fn, a, b, kinks) {
    if (!(b > a)) return fn(a);
    const pts = [a, ...kinks.filter((k) => k > a && k < b), b];
    let sum = 0;
    for (let p = 0; p + 1 < pts.length; p++) {
        const m = 0.5 * (pts[p] + pts[p + 1]), r = 0.5 * (pts[p + 1] - pts[p]);
        for (const [x, w] of GAUSS4) sum += w * r * fn(m + r * x);
    }
    return sum / (b - a);
}

// Граничные условия по узлам сетки по ширине. cellAverageMode — подвод тепла с поверхности по ячейке
// узла: коэффициенты — средние по ячейке, плюс их первые моменты для поправки на изменение температуры
// внутри ячейки (surfaceCellCorrection) — интеграл подвода по ячейке точен до второго порядка.
// Облучённость и горячий воздух у проёма меняются по ширине на масштабе меньше шага сетки: значение
// в узле — выборка такой функции, и ошибка скакала с положением узлов в 1,5–2 раза между соседними
// числами интервалов (8 мм). Без cellAverageMode — значения в точках (1D-столбцы, подточки оценки ошибки)
// ambient: { airC, radiationC } — температура воздуха цеха (конвекция, база температуры ТЭНа) и
// температура окружающих поверхностей, с которыми лист обменивается излучением (стены, станина, короба)
function createBoundaryContext(mach, material, gridY, ambient, cellAverageMode = false) {
    const Ny = gridY.nodeCount;
    const ambT = ambient.airC;
    const ambientTemperatureK = toKelvin(ambT);
    const surroundingsK_4 = Math.pow(toKelvin(ambient.radiationC), 4);

    const epsS = material.emissivity;
    const epsH_top = mach.heaters[0].box.heaterEmissivity;
    const epsH_bot = mach.heaters[1].box.heaterEmissivity;
    const epsEffH_top = (epsH_top * epsS) / (epsH_top + epsS - epsH_top * epsS);
    const epsEffH_bot = (epsH_bot * epsS) / (epsH_bot + epsS - epsH_bot * epsS);

    const hTop = mach.heaters[0].convectiveHeatTransferCoefficient;
    const hBot = mach.heaters[1].convectiveHeatTransferCoefficient;

    const precalcConvTopH = new Float64Array(Ny);
    const precalcConvTopAir = new Float64Array(Ny);
    const precalcConvBotH = new Float64Array(Ny);
    const precalcConvBotAir = new Float64Array(Ny);
    const convWeightsTop = new Float64Array(Ny);
    const convWeightsBot = new Float64Array(Ny);

    // Горячий воздух — над проёмом своего короба; ширина перехода задаётся параметрами ТЭНа
    const slotTop = getConvectionZone(mach.heaters[0]);
    const slotBot = getConvectionZone(mach.heaters[1]);
    const hAmbTop = mach.heaters[0].ambientConvectionCoefficient;
    const hAmbBot = mach.heaters[1].ambientConvectionCoefficient;
    // ячейка узла j: от середины до соседа до середины до следующего (у оси — от 0, у края — до узла)
    const cellOf = (j) => [j > 0 ? 0.5 * (gridY.y[j - 1] + gridY.y[j]) : 0, j < Ny - 1 ? 0.5 * (gridY.y[j] + gridY.y[j + 1]) : gridY.y[j]];
    const geomTop = getHeaterGeometry(mach.heaters[0]), geomBot = getHeaterGeometry(mach.heaters[1]);
    const kinks = [slotTop.halfWidthMm, slotTop.transitionEndMm, slotBot.halfWidthMm, slotBot.transitionEndMm,
        ...viewFactorKinks(geomTop), ...viewFactorKinks(geomBot)].sort((p, q) => p - q);
    // Край области (последний узел) — значение в точке: за ним лист продолжается, его ячейка не
    // определена, а 1D-двойник края, с которым сравнивается край при росте области, тоже в точке
    // (вдали от проёма подвод тепла по ширине гладкий — разница среднего и точки там пренебрежима)
    const pointAt = (j) => !cellAverageMode || Ny < 2 || j === Ny - 1;
    const sample = (fn, j) => {
        if (pointAt(j)) return fn(gridY.y[j]);
        const [a, b] = cellOf(j);
        return cellAverage(fn, a, b, kinks);
    };
    // Конвекция: q = H(y)·(T_возд(y) − T), H = w·h + (1 − w)·h_окр, T_возд = w·T_ТЭН + (1 − w)·T_окр.
    // Среднее по ячейке: H̄ и доля r = ⟨w·H⟩/H̄ (тогда H̄·(r·T_ТЭН + (1 − r)·T_окр − T) — точное среднее)
    for (let j = 0; j < Ny; j++) {
        const wT = (y) => smoothStepCosine(y, slotTop.halfWidthMm, slotTop.transitionEndMm);
        const HT = sample((y) => wT(y) * hTop + (1 - wT(y)) * hAmbTop, j);
        precalcConvTopH[j] = HT;
        convWeightsTop[j] = sample((y) => wT(y) * (wT(y) * hTop + (1 - wT(y)) * hAmbTop), j) / HT;

        const wB = (y) => smoothStepCosine(y, slotBot.halfWidthMm, slotBot.transitionEndMm);
        const HB = sample((y) => wB(y) * hBot + (1 - wB(y)) * hAmbBot, j);
        precalcConvBotH[j] = HB;
        convWeightsBot[j] = sample((y) => wB(y) * (wB(y) * hBot + (1 - wB(y)) * hAmbBot), j) / HB;
    }

    // vf — коэффициент обмена с коробом (ТЭН + яркость остальной видимой части короба); box — доля
    // полусферы, занятая коробом. Окружение — всё за коробом: 1 − box
    const vfTop = makeExchangeFactor(geomTop), vfBot = makeExchangeFactor(geomBot);
    const viewFactorsTop = Float64Array.from({ length: Ny }, (_, j) => sample(vfTop, j));
    const viewFactorsBot = Float64Array.from({ length: Ny }, (_, j) => sample(vfBot, j));
    // Окружение и наружные грани профиля: q = A·(T_окр⁴ − T⁴) + B·(T_p⁴ − T⁴), A = ε_s·σ·(1 − F_щели − F_нар),
    // B = ε_eff,p·σ·F_нар. В узле — как один член (A + B)·(T_env⁴ − T⁴), T_env⁴ = (A·T_окр⁴ + B·T_p⁴)/(A + B)
    const envTop = makeEnvironmentExchange(mach.heaters[0], geomTop, epsS, ambT, ambient.radiationC);
    const envBot = makeEnvironmentExchange(mach.heaters[1], geomBot, epsS, ambT, ambient.radiationC);
    const envCoefTop = Float64Array.from({ length: Ny }, (_, j) => sample(envTop.coef, j));
    const envCoefBot = Float64Array.from({ length: Ny }, (_, j) => sample(envBot.coef, j));
    const envK4 = (env, coef) => Float64Array.from({ length: Ny }, (_, j) => (coef[j] > 0 ? sample(env.coefK4, j) / coef[j] : surroundingsK_4));
    const envTopK4 = envK4(envTop, envCoefTop), envBotK4 = envK4(envBot, envCoefBot);
    // Первые моменты коэффициентов при T по ячейке: ⟨c·(y − y_j)⟩ — поправка на изменение температуры
    // внутри ячейки (T ≈ T_j + T′·(y − y_j)): подвод тепла по ячейке точен до второго порядка
    const radBaseTop = mach.heaters[0].radiationGain * epsEffH_top * SIGMA, radBaseBot = mach.heaters[1].radiationGain * epsEffH_bot * SIGMA;
    const moment = (fn, j) => {
        if (pointAt(j)) return 0;
        const [a, b] = cellOf(j), yj = gridY.y[j];
        return cellAverage((y) => fn(y) * (y - yj), a, b, kinks);
    };
    const wTop = (y) => smoothStepCosine(y, slotTop.halfWidthMm, slotTop.transitionEndMm);
    const wBot = (y) => smoothStepCosine(y, slotBot.halfWidthMm, slotBot.transitionEndMm);
    const momConvTop = Float64Array.from({ length: Ny }, (_, j) => moment((y) => wTop(y) * hTop + (1 - wTop(y)) * hAmbTop, j));
    const momConvBot = Float64Array.from({ length: Ny }, (_, j) => moment((y) => wBot(y) * hBot + (1 - wBot(y)) * hAmbBot, j));
    const momRadTop = Float64Array.from({ length: Ny }, (_, j) => moment((y) => radBaseTop * vfTop(y) + envTop.coef(y), j));
    const momRadBot = Float64Array.from({ length: Ny }, (_, j) => moment((y) => radBaseBot * vfBot(y) + envBot.coef(y), j));
    const momGeom = Float64Array.from({ length: Ny }, (_, j) => moment(() => 1, j));
    const ctx = {
        mach,
        ambT,
        Ny,
        cellAverageMode,
        momConvTop, momConvBot, momRadTop, momRadBot, momGeom,
        viewFactorsTop,
        viewFactorsBot,
        // Обмен с окружением и наружными гранями профиля (коэффициент и эффективная T⁴ по узлам)
        radLossTop: envCoefTop,
        radLossBot: envCoefBot,
        envTopK4,
        envBotK4,
        T_top_K: 0,
        T_bot_K: 0,
        T_top_K_4: 0,
        T_bot_K_4: 0,
        ambientTemperatureK,
        surroundingsK_4,
        radFactorTopBase: mach.heaters[0].radiationGain * epsEffH_top * SIGMA,
        radFactorBotBase: mach.heaters[1].radiationGain * epsEffH_bot * SIGMA,
        radFactorAmbient: epsS * SIGMA,
        convWeightsTop,
        convWeightsBot,
        precalcConvTopH,
        precalcConvTopAir,
        precalcConvBotH,
        precalcConvBotAir
    };

    updateBoundaryContextForTime(ctx, 0);
    return ctx;
}

function updateBoundaryContextForTime(bc, timeSeconds) {
    const T_top_K = getDynamicHeaterTempK(bc.mach.heaters[0], bc.ambT, timeSeconds);
    const T_bot_K = getDynamicHeaterTempK(bc.mach.heaters[1], bc.ambT, timeSeconds);

    bc.T_top_K = T_top_K;
    bc.T_bot_K = T_bot_K;
    bc.T_top_K_4 = Math.pow(T_top_K, 4);
    bc.T_bot_K_4 = Math.pow(T_bot_K, 4);

    const ambK = bc.ambientTemperatureK;
    for (let j = 0; j < bc.Ny; j++) {
        const wTop = bc.convWeightsTop[j];
        bc.precalcConvTopAir[j] = wTop * T_top_K + (1 - wTop) * ambK;

        const wBot = bc.convWeightsBot[j];
        bc.precalcConvBotAir[j] = wBot * T_bot_K + (1 - wBot) * ambK;
    }
}

function buildAccuracyMetrics(mode, maxLinearResidual, maxPicardError, outputs, errorTargetK = null) {
    return {
        accuracyMode: mode,
        // заданная цель по ошибке (К), если расчёт шёл под общую цель
        errorTargetK: Number.isFinite(errorTargetK) ? errorTargetK : null,
        // Части ошибки в одной выходной точке, сложенные как независимые (combinedError), + остаток итераций Пикара
        errorBoundC: outputs.bound + maxPicardError,
        timeIntegrationErrorC: outputs.T,
        spatialGridErrorXC: outputs.X,
        spatialGridErrorYC: outputs.Y,
        spatialGridErrorXHeatingEndC: outputs.XHeatingEnd,
        spatialGridErrorXEndC: outputs.XEnd,
        spatialGridErrorXSurfaceC: outputs.XSurf,
        spatialGridErrorYAxisC: outputs.YAxis,
        spatialGridErrorYZoneC: outputs.YZone,
        // граница зоны гибки (мм от оси) в момент гибки — там части ошибки складываются
        bendZoneBoundaryPosMm: outputs.zonePosMm,
        picardConvergenceErrorC: maxPicardError,
        linearResidual: maxLinearResidual,
        // та же оценка в единицах результата
        heatingTimeErrorS: outputs.heatingTimeErrorS,
        bendingZoneBoundaryErrorMm: outputs.zoneMm,
        heatingTimeErrorParts: outputs.heatingTimeParts || null,
        // части ошибки средней по толщине температуры на оси в конце расчёта
        axisMeanErrorParts: outputs.axisMean || null,
        bendingZoneBoundaryErrorParts: outputs.zoneParts || null,
        // части оценки в точке, где она наибольшая (их сумма с остатком итераций и есть оценка):
        // point — ось ("axis", depthMm — глубина от верхней поверхности) или граница зоны ("zone"),
        // moment — конец нагрева ("heatingEnd") или момент гибки ("bend")
        errorBoundBreakdown: outputs.worst
            ? { ...outputs.worst, picardC: maxPicardError }
            : null
    };
}

// Минимум температуры по толщине на оси — по профилю, а не только по узлам (coldestPoint): иначе момент достижения
// цели зависел бы от того, попал ли узел в точку минимума
const minAcrossThicknessK = (T, xCoords, Nx, strideX) => coldestPoint(xCoords, Nx, (i) => T[i * strideX]).value;

// Величина, по которой проверяется цель нагрева: минимум по толщине (на оси) или
// наибольшая из температур поверхностей
function criticalValueK(T, targetType, xCoords, Nx, strideX, idxTop, idxBot) {
    return targetType === "minTemperature"
        ? minAcrossThicknessK(T, xCoords, Nx, strideX)
        : Math.max(T[idxTop], T[idxBot]);
}

// Снимок решённого полушага пробы: решение, LU и её теплоёмкость — чтобы повторить шаг без пересчёта
function probeSnapshot(sol, LU, heatCap, res, pic) {
    return { sol: Float64Array.from(sol), LU: Float64Array.from(LU), heatCap: Float64Array.from(heatCap), res, pic };
}

function isTargetReached2D(T, Nx, strideX, target, targetK, outCurrentValue, xCoords) {
    if (!target || target.type === "time") return false;
    if (target.type === "minTemperature") {
        const minValK = minAcrossThicknessK(T, xCoords, Nx, strideX);
        if (outCurrentValue) outCurrentValue.v = minValK;
        return minValK >= targetK;
    }
    if (target.type === "surfaceTemperature") {
        const topK = T[0];
        const botK = T[(Nx - 1) * strideX];
        const maxSurfaceK = topK > botK ? topK : botK;
        if (outCurrentValue) outCurrentValue.v = maxSurfaceK;
        return maxSurfaceK >= targetK;
    }
    return false;
}

// ============================================================================
// 7. ГЛАВНЫЙ ЦИКЛ 2D СИМУЛЯЦИИ НАГРЕВА И ОХЛАЖДЕНИЯ
// ============================================================================
// Кэш планов сеток (в памяти расчётного потока — на время сессии): подбор сеток — больше половины
// времени расчёта, а повторные расчёты с теми же параметрами (оптимизатор фазы регулятора, возврат к
// посчитанной детали) получают тот же план. Ключ — все параметры, кроме фазы регулятора: от неё ошибки
// меняются мало; если с планом из кэша ошибка выходит за допуск, план подбирается заново
const PLAN_CACHE_LIMIT = 100;
const planCache = new Map();
// Полный расчёт вышел за допуск — сетки и шаг плана уплотняются по измеренной ошибке и расчёт повторяется
// (без нового подбора). Обычно хватает одного раза
const MAX_PLAN_REFINEMENTS = 3;
const rememberPlan = (key, plan) => {
    planCache.delete(key);
    planCache.set(key, plan);
    if (planCache.size > PLAN_CACHE_LIMIT) planCache.delete(planCache.keys().next().value);
};
const PHASE_KEYS = new Set(["pidPhaseOffsetSeconds", "phaseSeconds"]);
// omit — ключи, от которых результат не зависит
function cacheKeyOf(params, omit = new Set()) {
    let hasFunction = false;
    const key = JSON.stringify(params, (k, v) => {
        if (typeof v === "function") hasFunction = true;
        return omit.has(k) ? undefined : v;
    });
    // свойства материала функциями в ключ не попадают — такие расчёты не кэшируются
    return hasFunction ? null : key;
}

// Средняя по толщине: трапеции с поправкой на кривизну профиля (узлов мало, профиль выпуклый)
function meanAcrossThickness(column, x) {
    const Nx = x.length;
    const second = (i) => {
        const k = Math.min(Nx - 2, Math.max(1, i)), h0 = x[k] - x[k - 1], h1 = x[k + 1] - x[k];
        return 2 * ((column[k + 1] - column[k]) / h1 - (column[k] - column[k - 1]) / h0) / (h0 + h1);
    };
    let integral = 0;
    for (let i = 0; i + 1 < Nx; i++) {
        const h = x[i + 1] - x[i];
        integral += 0.5 * h * (column[i] + column[i + 1]) - h * h * h / 24 * (second(i) + second(i + 1));
    }
    return integral / (x[Nx - 1] - x[0]);
}

// Самая холодная, самая горячая точка и средняя температура по толщине на оси в момент гибки (без паузы — в
// конце нагрева), °C. Минимум — непрерывного профиля; максимум — на поверхности или внутри (после паузы
// поверхности остывают)
export function bendingProfileC(result) {
    const P = result?.temperatureProfile;
    if (!P) return null;
    const { xCoordinatesMm: x, Nx, T } = P.pause;
    const column = Float64Array.from({ length: Nx }, (_, i) => T[i * P.Ny]);
    return { mean: meanAcrossThickness(column, x), min: minAcrossThicknessK(column, x, Nx, 1), max: -minAcrossThicknessK(column.map((v) => -v), x, Nx, 1) };
}

// Расчёт с целью FORMING_CENTER_TARGET: время нагрева t, при котором средняя по толщине температура при гибке
// равна цели. Вместе с температурой расчёт ведёт её производную по времени нагрева S = ∂T/∂t (meanTargetC): в
// конце нагрева это скорость нагрева, дальше она переносится через паузу той же матрицей шага, что и ошибка.
// По ней виден наклон f(t) = T_средняя − T_цели, и конец нагрева можно сдвинуть на небольшое Δt без повторного
// расчёта: T + S·Δt.
// 1. Время ищется на грубых сетках методом Ньютона. Ошибка сеток вычитается, поэтому и здесь время верно до
//    долей секунды.
// 2. Полный расчёт — при найденном времени: оставшиеся доли секунды убирает сдвиг. Если сдвиг велик (его
//    ошибка различима) или расчёт вышел за допуск, он повторяется при уточнённом времени
const FORMING_CENTER_MAX_RUNS = 12;
// Грубый поиск: интервалов по толщине на нагреве и в паузе (слой остывания у поверхности тоньше) и допуск
const CENTER_SEARCH_INTERVALS_X = [4, 7];
const CENTER_SEARCH_TOLERANCE_K = 1;
// Сдвиг допустим, пока его ошибка не больше этой доли погрешности расчёта
const CENTER_SHIFT_ERROR_SHARE = 0.1;
function simulateFormingCenter(args) {
    const { thicknessMm, material, machine, simulation, onProgress, usePlanCache = true, runCache = null } = args;
    const start = performance.now();
    const centerC = simulation.target.value ?? (material.minFormingTemp + material.maxFormingTemp) / 2;
    const maxTime = simulation.maxTimeSeconds;
    let cpuUnits = 0;
    let repeated = true;        // все расчёты были готовы (runCache)
    // f — отклонение средней от цели, rate — его производная по времени нагрева; f = 0 — остаток убран сдвигом
    const measure = (r) => {
        cpuUnits += r?.technicalMetrics?.cpuWorkloadUnits || 0;
        repeated = repeated && r?.repeated === true;
        return { r, t: r?.heatingTimeSeconds, f: r?.meanTarget?.offsetK ?? NaN, rate: r?.meanTarget?.rateKps ?? NaN };
    };
    // Следующее время: шаг Ньютона, не выходя из вилки f(lo) < 0 ≤ f(hi), иначе — её середина
    let lo = 0, hi = Infinity;
    const nextTime = (p) => {
        if (p.f === 0) return p.t;
        if (p.f < 0) lo = Math.max(lo, p.t); else hi = Math.min(hi, p.t);
        const t = p.t - p.f / p.rate;
        if (t > lo && t < hi) return Math.min(t, maxTime);
        return Number.isFinite(hi) ? (lo + hi) / 2 : maxTime;
    };
    const unreachable = (p) => p.f < 0 && p.t >= maxTime;
    const notReached = () => makeError(`Target not reached within maxTimeSeconds = ${maxTime} s: mean temperature through the thickness after the pause ${centerC} °C. Increase maxTimeSeconds or heating power.`, {}, { code: "notReachedMean", params: { limitS: maxTime, target: centerC } });

    const [heatingX, pauseX] = CENTER_SEARCH_INTERVALS_X.map((n) => surfaceRefinedCoordinatesX(thicknessMm, n));
    const search = (target) => measure(simulate2DHeating({
        thicknessMm, material, machine,
        // перегрев останавливает только полный расчёт: иначе время, которое до перегрева достижимо, не нашлось бы
        simulation: { ...simulation, target, stopAtMaxTemperature: false, accuracyMode: { gridErrorXK: CENTER_SEARCH_TOLERANCE_K, gridErrorYK: CENTER_SEARCH_TOLERANCE_K, timeToleranceK: CENTER_SEARCH_TOLERANCE_K } },
        gridCoordinatesX: heatingX,
        gridCoordinatesXPause: (simulation.cooling?.timeSeconds || 0) > 0 ? pauseX : null,
        gridZoneIntervalsY: MIN_RESULT_ZONE_INTERVALS_Y,
        meanTargetC: centerC,
        runCache
    }));
    // первое приближение — время, за которое до цели доходит холодная точка
    let p = search({ type: "minTemperature", value: centerC });
    if (!Number.isFinite(p.f)) p = search({ type: "time", value: maxTime / 2 });
    for (let k = 0; k < FORMING_CENTER_MAX_RUNS && Number.isFinite(p.f) && p.f !== 0; k++) {
        if (unreachable(p)) return notReached();
        p = search({ type: "time", value: nextTime(p) });
    }
    if (!Number.isFinite(p.f)) return p.r;

    // план сеток — из кэша (он не зависит от фазы регулятора) и общий для повторных расчётов
    const cacheKey = usePlanCache ? cacheKeyOf({ thicknessMm, material, machine, simulation }, PHASE_KEYS) : null;
    const holder = { plan: (cacheKey && planCache.get(cacheKey)) || null };
    // прогресс: почти всё — первый расчёт (с подбором сеток)
    const spans = [[5, 95], [95, 99]];
    let t = p.t, aborted = false, shown = 0, refinements = 0;
    // Прогресс одного расчёта: занимает долю [a, b] общего, до него сделана работа done; назад не идёт
    const progressOf = ([a, b], done) => (percent, info) => {
        shown = Math.max(shown, Math.round(a + (b - a) * percent / 100));
        const stop = onProgress(shown, info && { ...info, calculationTimeMs: performance.now() - start, cpuWorkloadUnits: done + info.cpuWorkloadUnits });
        if (stop === true) aborted = true;
        return stop;
    };
    lo = 0;
    hi = Infinity;
    const { heatingTimeToleranceS } = resolveSimulationConfig(simulation);
    for (let k = 0; k < FORMING_CENTER_MAX_RUNS; k++) {
        // допуск времени нагрева — в ошибку средней температуры
        const meanToleranceK = heatingTimeToleranceS > 0 && p.rate > 0 ? heatingTimeLimitK(heatingTimeToleranceS, p.rate) : null;
        p = measure(simulate2DHeating({
            ...args, usePlanCache: false, planHolder: holder, deferRefinement: true, refinements, meanTargetC: centerC, meanToleranceK,
            simulation: { ...simulation, target: { type: "time", value: t } },
            onProgress: onProgress && progressOf(spans[Math.min(k, spans.length - 1)], cpuUnits)
        }));
        if (aborted || !Number.isFinite(p.f) || (p.f === 0 && !p.r.planRefined)) break;
        if (unreachable(p)) return notReached();
        if (p.r.planRefined) refinements++;
        t = nextTime(p);
    }
    const { r, rate } = p, e = bendingProfileC(r);
    if (!e || !Number.isFinite(p.f)) return r; // нет решения или нагрев остановлен на температуре деструкции
    if (cacheKey && holder.plan) rememberPlan(cacheKey, holder.plan);
    if (onProgress && !aborted) onProgress(100, { calculationTimeMs: performance.now() - start, cpuWorkloadUnits: cpuUnits, accuracy: r.technicalMetrics.accuracy, iterations: r.technicalMetrics.iterations });
    const warnings = [...(r.warnings || [])];
    const perK = rate > 0 ? 1 / rate : null;
    if (perK > HEATING_TIME_SENSITIVITY_WARNING_S_PER_K) {
        warnings.push({ code: "nearEquilibrium", params: { seconds: Math.round(perK) } });
    }
    // Ошибка времени нагрева — как у остальных целей: ошибка величины цели / скорость её роста. Остаток
    // подбора времени отнесён к шагу по времени (это тоже неточность момента)
    const meanError = r.technicalMetrics.accuracy.axisMeanErrorParts;
    const searchErrorK = Math.abs(p.f) + r.meanTarget.errorK;
    const timeParts = meanError && perK > 0
        ? { thicknessS: meanError.thicknessC * perK, widthS: meanError.widthC * perK, timeS: (meanError.timeC + searchErrorK) * perK }
        : null;
    // выход за диапазон меньше погрешности расчёта неразличим
    const errorK = r.technicalMetrics.accuracy.errorBoundC || 0;
    if (e.max - material.maxFormingTemp > errorK || material.minFormingTemp - e.min > errorK) {
        warnings.push({
            code: "outsideForming",
            params: { min: Number(e.min.toFixed(1)), max: Number(e.max.toFixed(1)), formMin: material.minFormingTemp, formMax: material.maxFormingTemp }
        });
    }
    return {
        ...r,
        repeated,
        warnings,
        formingCenter: { centerC, meanC: e.mean, minC: e.min, maxC: e.max },
        technicalMetrics: {
            ...r.technicalMetrics,
            calculationTimeMs: performance.now() - start,
            cpuWorkloadUnits: cpuUnits,
            accuracy: {
                ...r.technicalMetrics.accuracy, heatingRateKps: rate, heatingTimePerKelvinS: perK,
                heatingTimeErrorS: timeParts ? (combinedError(meanError.thicknessC, meanError.widthC, meanError.timeC) + searchErrorK) * perK : null,
                heatingTimeErrorParts: timeParts
            }
        }
    };
}

export function simulate2DHeating(args) {
    // planHolder — { plan }: план сеток, общий для серии расчётов с близким временем нагрева
    // deferRefinement — при выходе за допуск уплотнённый план только сохранить (в planHolder) и вернуть расчёт
    // с planRefined: серия всё равно повторяет расчёт; plan, refinements — повтор с уплотнённым планом
    // subtractError — вычитать найденную ошибку из результата; false — пробные расчёты подбора сеток: им нужны
    // поля и ошибка сетки как есть
    // meanTargetC — сдвинуть конец нагрева так, чтобы средняя по толщине при гибке стала равна этой температуре
    // (simulateFormingCenter); в ответе — meanTarget
    // meanToleranceK — допустимая ошибка этой средней (из допуска времени нагрева)
    // runCache — Map готовых расчётов серии, где меняются только допуски (задачи Grid оптимизатора). Число узлов
    // целое, поэтому близкие допуски дают ту же сетку, а с ней и тот же расчёт: он берётся готовым. repeated в
    // ответе — готов весь расчёт вместе с подбором сеток, то есть и нагрузка та же
    const { thicknessMm, material, machine, simulation, storeHistory = false, onProgress, gridCoordinatesX = null, gridCoordinatesXPause = null, gridZoneIntervalsY = null, heatingTimeEstimateS = null, usePlanCache = true, planHolder = null, plan: givenPlan = null, deferRefinement = false, refinements = 0, subtractError = true, meanTargetC = null, meanToleranceK = null, runCache = null } = args;
    // heatingTimeEstimateS — ожидаемое время нагрева для расчётов с заданной сеткой (у остальных — из подбора)
    const calculationStart = performance.now();

    // --- 7.1. Валидация входных данных ---
    const validation = validateSimulationParams({ thicknessMm, material, machine, simulation });
    if (!validation.isValid) return makeError(validation.errors.join(" "), {}, { code: "badInput" });
    if (simulation.target.type === FORMING_CENTER_TARGET) return simulateFormingCenter(args);

    const mach = normalizeMachine(machine);
    if (!mach) return makeError("Invalid machine.");

    const matModel = createMaterialModel(material);
    if (!matModel) return makeError("Invalid material model.");
    // Схема по времени записана для энтальпии E(T) (теплоёмкость — секущая между слоями, со скачком cp
    // при стекловании), поэтому и её ошибка — по производным E по времени, а в кельвинах — делённая на
    // теплоёмкость. Производные самой T у стеклования резко меняются (там меняется cp), хотя E(t) гладкая
    const enthalpyDiff = (TaK, TbK) => {
        const p = matModel.get(TaK - 273.15, TbK - 273.15);
        return p.density * p.cp * (TaK - TbK);
    };
    const heatCapacity = (TaK, TbK) => {
        const p = matModel.get(TaK - 273.15, TbK - 273.15);
        return p.density * p.cp;
    };
    // теплоёмкость при температуре TK (не секущая): во столько раз запас тепла меняется при малом сдвиге T
    const heatCapacityAt = (TK) => heatCapacity(TK, TK);
    // Вторая и третья производные E по времени в узле по слоям t(n+1), t(n), t(n−1), t(n−2), в К/с² и К/с³
    // (делённые на теплоёмкость шага); h2, h1, h0 — длины трёх последних шагов
    // dEab и hc — приращение энтальпии и теплоёмкость шага (vA, vB): в переносе ошибки они уже
    // посчитаны для узла, повторный расчёт свойств материала не нужен
    const timeSecondDerivative = (vA, vB, vC, h2, h1, dEab = enthalpyDiff(vA, vB), hc = heatCapacity(vA, vB)) =>
        2 * (dEab / h2 - enthalpyDiff(vB, vC) / h1) / (h2 + h1) / hc;
    const timeThirdDerivative = (vA, vB, vC, vD, h2, h1, h0, dEab = enthalpyDiff(vA, vB), hc = heatCapacity(vA, vB)) => {
        const tA = h2, tB = 0, tC = -h1, tD = -h1 - h0;
        const dAB = dEab / (tA - tB), dBC = enthalpyDiff(vB, vC) / (tB - tC), dCD = enthalpyDiff(vC, vD) / (tC - tD);
        return 6 * ((dAB - dBC) / (tA - tC) - (dBC - dCD) / (tB - tD)) / (tA - tD) / hc;
    };

    // --- 7.2. Построение сетки и проверка лимитов памяти ---
    const cfgGiven = resolveSimulationConfig(simulation);
    // Общая цель: части (сетки и шаг по времени) делит модель; расчёты подбора задают части сами
    const planned = cfgGiven.errorTargetK != null && !gridCoordinatesX && !gridZoneIntervalsY;
    const corrected = subtractError;
    lastSimulationError = null;
    const cacheKey = planned && usePlanCache ? cacheKeyOf({ thicknessMm, material, machine, simulation }, PHASE_KEYS) : null;
    const cachedPlan = givenPlan || (planned && ((cacheKey && planCache.get(cacheKey)) || planHolder?.plan)) || null;
    // Самый строгий допуск — масштаб пробных расчётов. Допуск времени нагрева переводится в К по скорости нагрева
    // контролируемой точки в момент цели, по быстрому 1D-расчёту: на оси 2D-расчёт ведёт себя как 1D. Скорость —
    // секущая последнего шага: первый расчёт с крупными шагами даёт её грубо, второй — с допуском по времени на
    // уровне полученной цели. Это только масштаб; сам план — по скорости из 2D
    const limits = { temperatureK: cfgGiven.errorTargetK, timeS: simulation.target.type === "time" ? null : cfgGiven.heatingTimeToleranceS, meanK: meanToleranceK };
    const probeTargetK = () => {
        let limitK = limits.meanK ?? Infinity;
        for (let pass = 0; pass < 2 && limits.timeS > 0; pass++) {
            const r = simulate2DHeating({ thicknessMm, material, machine, simulation: { ...simulation, oneDimensional: true, accuracyMode: { gridErrorXK: limits.temperatureK, gridErrorYK: limits.temperatureK, timeToleranceK: Math.min(limitK, Number.MAX_VALUE) } }, gridCoordinatesX: uniformCoordinatesX(thicknessMm, MIN_GRID_NODES_X), subtractError: false });
            const rate = r?.technicalMetrics?.accuracy?.heatingRateKps;
            if (!(rate > 0) || !r.reachedTarget) break;
            limitK = heatingTimeLimitK(limits.timeS, rate);
        }
        return Math.min(limits.temperatureK, limitK);
    };
    // план из кэша — без затрат на подбор (прогресс — только основной расчёт)
    const budget = cachedPlan
        ? { ...cachedPlan.budget, cpuUnits: 0, xGrid: { ...cachedPlan.budget.xGrid, cpuUnits: 0 } }
        : planned ? planErrorBudget({ thicknessMm, material, machine, simulation }, probeTargetK(), limits) : null;
    if (planned && !budget) return makeError(lastSimulationError?.message ?? "Error budget planning failed.", {}, lastSimulationError ?? undefined);
    const currentPlan = cachedPlan || { budget };
    if (cacheKey) rememberPlan(cacheKey, currentPlan);
    if (planned && planHolder) planHolder.plan = currentPlan;
    // Остатки сеток — из плана; у расчётов с отдельными допусками частей (задачи Grid) — измеренные один раз на задачу.
    // У расчётов на заданных сетках (пробных) их нет: оценкой служит вся найденная ошибка
    const remainders = !corrected ? null : budget ? budget.remainders : gridCoordinatesX || gridZoneIntervalsY ? null
        : planHolder?.remainders || measuredRemainders({ thicknessMm, material, machine, simulation: { ...simulation, accuracyMode: null } });
    if (planHolder && remainders) planHolder.remainders = remainders;
    const partsMode = budget ? { gridErrorXK: budget.gridErrorXK, gridErrorYK: budget.gridErrorYK, timeToleranceK: budget.timeToleranceK } : null;
    const cfg = partsMode ? { ...cfgGiven, ...partsMode, heatingTimeToleranceK: partsMode.timeToleranceK } : cfgGiven;
    const simulationParts = partsMode ? { ...simulation, accuracyMode: partsMode } : simulation;
    // Узлы по толщине: заданные (расчёты подбора сетки) или подобранные под допустимую ошибку
    const autoX = gridCoordinatesX ? null : (budget?.xGrid || autoCoordinatesX({ thicknessMm, material, machine, simulation: simulationParts }, cfg.gridErrorXK));
    if (!gridCoordinatesX && !autoX) return makeError("Grid X selection failed.");
    const coordinatesX = gridCoordinatesX || autoX.coords;
    // Сетка по толщине на паузу (перестройка в конце нагрева); null — та же, что на нагреве
    const coordinatesXPause = gridCoordinatesX ? gridCoordinatesXPause : (autoX.pauseCoords || null);
    let Nx = coordinatesX.length;
    // Сетка по ширине: узлы зоны нагрева сразу в 2D, внешние столбцы добавляются по ходу расчёта
    // Интервалы зоны нагрева по ширине: заданные (расчёты подбора) или подобранные под допустимую ошибку
    // Прогресс — доля нагрузки: подбор сеток (известна по факту) + основной расчёт (прогноз)
    const searchCpuX = (autoX ? autoX.cpuUnits : 0) + (budget ? budget.cpuUnits : 0);
    // узлов по толщине в среднем по шагам (у нагрева и паузы свои сетки) — для прогноза нагрузки
    const nodesXMean = autoX && coordinatesXPause
        ? (coordinatesX.length * autoX.heatingSteps + coordinatesXPause.length * (autoX.totalSteps - autoX.heatingSteps)) / autoX.totalSteps
        : coordinatesX.length;
    let searchPercent = 0;      // прогресс не убывает: прогноз основного расчёта уточняется
    const mainCpuAt = (run, NyMain) => predictMainCpuUnits(run, nodesXMean, cfg.timeToleranceK, NyMain);
    const reportSearch = (cpuY, run, NyNext) => {
        if (!onProgress) return;
        const done = searchCpuX + cpuY;
        searchPercent = Math.max(searchPercent, Math.floor(100 * done / (done + mainCpuAt(run, NyNext))));
        onProgress(searchPercent, { calculationTimeMs: performance.now() - calculationStart, cpuWorkloadUnits: done });
    };
    const zoneIntervalsGiven = gridZoneIntervalsY || (budget ? budget.zoneIntervalsY : null);
    const autoY = cfg.is1D || zoneIntervalsGiven ? null : autoZoneIntervalsY({ thicknessMm, material, machine, simulation: simulationParts, heatingTimeS: autoX?.heatingTimeSeconds, runCache }, cfg.gridErrorYK, reportSearch, mainCpuAt);
    if (!cfg.is1D && !zoneIntervalsGiven && !autoY) return makeError("Grid Y selection failed.");
    // не реже сетки, при которой оценка ошибки по ширине верна: она вычитается из результата
    const zoneIntervals = zoneIntervalsGiven || (autoY && Math.max(autoY.intervals, corrected && autoX ? resolvingZoneIntervals(material, mach, simulation.temperatures.initialC, autoX.heatingTimeSeconds, simulation.cooling?.timeSeconds || 0) : 0));
    // Ожидаемое время нагрева: заданное, из подбора сетки по толщине или наибольшее допустимое
    const expectedHeatingS = simulation.target.type === "time" ? simulation.target.value : (autoX?.heatingTimeSeconds ?? heatingTimeEstimateS ?? simulation.maxTimeSeconds);
    const pauseS = simulation.cooling?.timeSeconds || 0;
    // Подбор сеток — часть работы расчёта
    const searchCpuUnits = searchCpuX + (autoY ? autoY.cpuUnits : 0);
    // Допуск, по которому область растёт вбок, — допуск по ширине, округлённый вниз до степени двойки: у близких
    // допусков область растёт одинаково, и готовый расчёт серии годится им всем
    const growthToleranceK = 2 ** Math.floor(Math.log2(cfg.gridErrorYK));
    // Расчёт определяют исходные данные, сетки и допуски по времени и роста области
    const runKey = runCache && !planned ? cacheKeyOf({
        thicknessMm, material, machine, simulation: { ...simulation, accuracyMode: null }, coordinatesX, coordinatesXPause, zoneIntervals, expectedHeatingS, growthToleranceK,
        timeTolerancesK: [cfg.timeToleranceK, cfg.heatingTimeToleranceK], subtractError, meanTargetC, storeHistory
    }) : null;
    // Предупреждения о сетках — по допускам этого расчёта: готовый мог делаться под другие
    const overTarget = (value, targetK) => value - targetK > ERROR_RESOLUTION_K;
    const gridWarnings = ({ spatialGridErrorXC: x, spatialGridErrorYC: y }) => [
        ...(!budget && autoX && overTarget(x, cfg.gridErrorXK) ? [`Grid error X ${x.toFixed(3)} K exceeds the target ${cfg.gridErrorXK} K.`] : []),
        ...(!budget && autoY && overTarget(y, cfg.gridErrorYK) ? [`Grid error Y ${y.toFixed(3)} K exceeds the target ${cfg.gridErrorYK} K.`] : [])
    ];
    const ready = runKey && runCache.get(runKey);
    if (ready) {
        const repeated = ready.searchCpuUnits.has(searchCpuUnits);
        ready.searchCpuUnits.add(searchCpuUnits);
        return {
            ...ready.result,
            ...(repeated && { repeated }),
            warnings: [...ready.warnings, ...gridWarnings(ready.result.technicalMetrics.accuracy)],
            technicalMetrics: { ...ready.result.technicalMetrics, calculationTimeMs: performance.now() - calculationStart, cpuWorkloadUnits: searchCpuUnits + ready.mainCpuUnits }
        };
    }
    const planY = cfg.is1D ? null : buildGridPlanY(mach, zoneIntervals, lateralLengthMm(material, simulation.temperatures.initialC, expectedHeatingS + pauseS));
    const activeY = cfg.is1D ? [0] : planY.inner.slice();
    let Ny = activeY.length;

    if (Nx > MAX_NODES_X || Ny > MAX_NODES_Y) {
        return makeError(`Grid dimensions (${Nx}x${Ny}) exceed technical limits.`);
    }

    let size2D = Nx * Ny;
    // Нумерация узлов внутри решателя: idx = i·strideX + j·strideY.
    // Ширина ленты = больший из шагов, а LU стоит ≈ N·ширина², поэтому лента идёт по
    // измерению с меньшим числом узлов: тонкий широкий лист — по толщине (X), толстый — по ширине (Y).
    // Наружу поля отдаются в порядке i·Ny + j.
    let bandAlongX = Nx < Ny;
    let strideX = bandAlongX ? 1 : Ny;
    let strideY = bandAlongX ? Nx : 1;
    let bandWidth = bandAlongX ? Nx : Ny;
    let abRowStride = bandWidth * 2 + 1;
    let lead = bandWidth;

    if (2 * size2D * abRowStride > MAX_BAND_MATRIX_ELEMENTS) {
        return makeError(`Band matrix size (${size2D * abRowStride}) exceeds memory safety limit.`);
    }

    let lastX = Nx - 1;
    let lastY = Ny - 1;
    let gridX = gridFromCoordinatesX(coordinatesX);
    // 1D-столбец — на оси или (для расчётов подбора) в заданной точке по ширине
    let gridY = cfg.is1D ? create1DStubGridY(simulation.oneDimensionalAtMm || 0) : gridFromCoordinatesY(activeY);
// --- 7.3. Инициализация буферов СЛАУ и предвычислений ---
    const initT = simulation.temperatures.initialC;
    const ambT = simulation.temperatures.ambientC;
    // Излучение в окружение — от температуры окружающих поверхностей; не задана — равна температуре воздуха
    const radiationC = simulation.temperatures.ambientRadiationC;
    const ambient = { airC: ambT, radiationC: Number.isFinite(radiationC) ? radiationC : ambT };
    const initTK = toKelvin(initT);
    let buffers = [
        new Float64Array(size2D).fill(initTK),
        new Float64Array(size2D).fill(initTK),
        new Float64Array(size2D).fill(initTK)
    ];
    let matrixA = new Float64Array(size2D * abRowStride);
    // Отдельный буфер под LU-разложение: на итерациях Пикара после первой разложение переиспользуется
    // (метод хорд с коррекцией по невязке), а матрица собирается заново только для расчёта невязки
    let matrixLU = new Float64Array(size2D * abRowStride);
    // теплоёмкость узлов, с которой собрана разложенная матрица (для переноса ошибки той же матрицей)
    let luHeatCap = new Float64Array(size2D);
    let chordResidual = new Float64Array(size2D);
    let rhsVec = new Float64Array(size2D);
    let solverX = new Float64Array(size2D);
    let origDiag = {
        c: new Float64Array(size2D),
        w: new Float64Array(size2D),
        e: new Float64Array(size2D),
        n: new Float64Array(size2D),
        s: new Float64Array(size2D)
    };
    const residualOut = { value: 0.0 };
    let precalc = precomputeSolverIndices(size2D, bandWidth);
    let bc = createBoundaryContext(mach, material, gridY, ambient, !cfg.is1D);
// --- 7.4. Параметры целевого состояния, фаз и счетчики ---
    const target = simulation.target;
    const targetType = target.type;
    const targetValue = target.value;
    const targetK = (targetType === "minTemperature" || targetType === "surfaceTemperature") ? toKelvin(targetValue) : null;
    const maxTimeSeconds = simulation.maxTimeSeconds;
    const simulationMaxTime = targetType === "time" ? Math.min(maxTimeSeconds, targetValue) : maxTimeSeconds;
    const decompTempK = toKelvin(material.decompositionTemp);
    const stopAtMaxTemperature = simulation.stopAtMaxTemperature === true;
    const totalCoolingTime = simulation.cooling?.timeSeconds || 0;
    // Разрешение по времени: шаг меньше него не меняет время в арифметике с плавающей точкой.
    // Шаг ниже этого — остановка; любой больший шаг допустим (на старте фазы при малом допуске
    // ошибка растёт как √h, и нужный шаг бывает порядка микросекунд)
    const MIN_TIME_STEP_S = Number.EPSILON * (simulationMaxTime + totalCoolingTime);
    const hCooling = simulation.cooling?.convectiveHeatTransferCoefficient || 8.0;
    // Стоимость проходов по реальной работе (откалибровано по времени расчёта, точность ±20%):
    //  LU-разложение ленты шириной bw: ≈ N·bw² умножений; прямая+обратная подстановка: ≈ 2·N·bw;
    //  сборка матрицы, свойства материала, граничные условия, проверки — ≈ 128 операций на узел
    //  перенос ошибки (оценка точности) на шаге: источники в узле — реконструкция по 4 узлам в точках
    //  Гаусса и на гранях по обеим осям, свойства материала, производные по времени — ≈ 300 операций
    //  на узел; плюс 3–4 подстановки с готовым разложением (поля X, Y, T и затухание). Он занимает
    //  треть-половину времени расчёта — без него нагрузка не отражала бы реальную цену шага
    const ERROR_SOURCE_COST_PER_NODE = 300;
    let CHORD_PASS_CPU_COST = chordPassCost(size2D, bandWidth);
    let PICARD_PASS_CPU_COST = picardPassCost(size2D, bandWidth);
    let MAX_ALLOWED_STEP_CPU_UNITS = PICARD_PASS_CPU_COST * 40;
    // Время прогрева поверхностной ячейки по толщине dx²/a: на меньших временах сетка не разрешает отклик
    // на скачок граничных условий. С него начинается подбор первого шага фазы
    const surfaceCellTime = (T) => {
        let t = Infinity;
        for (const [i, i2] of [[0, 1], [Nx - 1, Nx - 2]]) {
            const TK = T[i * strideX];
            const p = matModel.get(TK - 273.15, TK - 273.15);
            const dx = Math.abs(gridX.x[i2] - gridX.x[i]) * 1e-3;
            t = Math.min(t, dx * dx * p.density * p.cp / p.k);
        }
        return t;
    };
    // Первый шаг фазы подбирается заранее на столбце по толщине на оси листа (там поток от ТЭНов
    // наибольший; боковая теплопроводность за время первого шага не успевает сказаться): та же проба
    // удвоением шага, но в 1D — в сотни раз дешевле. Тогда проба в 2D проходит с первого раза, а не
    // тратит три решения на неудачную попытку
    const columnStep = (T0, Tout, h, j) => {
        const resA = new Float64Array(Nx), resB = new Float64Array(Nx), resC = new Float64Array(Nx), resR = new Float64Array(Nx);
        Tout.set(T0);
        const heating = currentPhase === "heating";
        for (let it = 0; it < MAX_PICARD_ITERATIONS; it++) {
            for (let i = 0; i <= lastX; i++) {
                const Tk = Tout[i];
                const props = matModel.get(Tk - 273.15, T0[i] - 273.15);
                const volHeatCap = props.density * props.cp;
                const dtk = h * props.k;
                let a = 0, cc = 0, b = volHeatCap, r = T0[i] * volHeatCap;
                if (i > 0 && i < lastX) {
                    a = -dtk * invDxH[i] * invDxL[i];
                    cc = -dtk * invDxH[i] * invDxR[i];
                    b -= a + cc;
                } else {
                    const top = i === 0;
                    const coeffNext = dtk * invDxH[i] * (top ? invDxR[i] : invDxL[i]);
                    if (top) cc = -coeffNext; else a = -coeffNext;
                    b += coeffNext;
                    const T3 = Tk * Tk * Tk, T4 = T3 * Tk;
                    let q, dq;
                    if (heating) {
                        const f = top ? bc.viewFactorsTop[j] : bc.viewFactorsBot[j];
                        const hConv = top ? bc.precalcConvTopH[j] : bc.precalcConvBotH[j];
                        const air = top ? bc.precalcConvTopAir[j] : bc.precalcConvBotAir[j];
                        const radBase = top ? bc.radFactorTopBase : bc.radFactorBotBase;
                        const heaterK4 = top ? bc.T_top_K_4 : bc.T_bot_K_4;
                        const loss = top ? bc.radLossTop[j] : bc.radLossBot[j];
                        const envK4 = top ? bc.envTopK4[j] : bc.envBotK4[j];
                        q = hConv * (air - Tk) + radBase * f * (heaterK4 - T4) + loss * (envK4 - T4);
                        dq = -hConv - 4 * (radBase * f + loss) * T3;
                    } else {
                        q = hCooling * (bc.ambientTemperatureK - Tk) + bc.radFactorAmbient * (bc.surroundingsK_4 - T4);
                        dq = -hCooling - 4 * bc.radFactorAmbient * T3;
                    }
                    b -= h * invDxH[i] * dq;
                    r += h * invDxH[i] * (q - dq * Tk);
                }
                resA[i] = a; resB[i] = b; resC[i] = cc; resR[i] = r;
            }
            for (let i = 1; i <= lastX; i++) {
                const m = resA[i] / resB[i - 1];
                resB[i] -= m * resC[i - 1];
                resR[i] -= m * resR[i - 1];
            }
            let maxDelta = 0, next = resR[lastX] / resB[lastX];
            maxDelta = Math.abs(next - Tout[lastX]);
            Tout[lastX] = next;
            for (let i = lastX - 1; i >= 0; i--) {
                next = (resR[i] - resC[i] * Tout[i + 1]) / resB[i];
                maxDelta = Math.max(maxDelta, Math.abs(next - Tout[i]));
                Tout[i] = next;
            }
            totalCpuUnits += Nx * (ASSEMBLY_COST_PER_NODE + 8);
            if (maxDelta < iterationToleranceK()) break;
        }
    };
    const predictStartStep = (T) => {
        const h0 = surfaceCellTime(T);
        if (currentPhase === "heating") updateBoundaryContextForTime(bc, time);
        const c0 = new Float64Array(Nx), full = new Float64Array(Nx), half = new Float64Array(Nx), two = new Float64Array(Nx);
        const probeErr = (h) => {
            let e = 0;
            for (let i = 0; i < Nx; i++) c0[i] = T[i * strideX];
            columnStep(c0, full, h, 0);
            columnStep(c0, half, 0.5 * h, 0);
            columnStep(half, two, 0.5 * h, 0);
            for (let i = 0; i < Nx; i++) e = Math.max(e, Math.abs(two[i] - full[i]));
            return e;
        };
        const tol = phaseTimeToleranceK();
        // Только уменьшаем: при ошибке меньше допуска старт остаётся на масштабе прогрева ячейки
        // (больший первый шаг дал бы ошибку старта до самого допуска, а она к моменту гибки не успевает затухнуть)
        let h = h0, err = probeErr(h), prev = null;
        if (err <= tol) return h0;
        // Корень err(h) = tol по секущей в логарифмах (показатель q — по двум пробам, до второй —
        // нижняя граница). Возвращается наибольший опробованный шаг, у которого ошибка в допуске;
        // если такого нет — шаг с гарантией по нижней границе q
        let best = 0;
        for (let k = 0; k < MAX_PICARD_ITERATIONS && err > 0 && Math.abs(err - tol) > iterationToleranceK(); k++) {
            const q = prev ? clamp(Math.log(prev[1] / err) / Math.log(prev[0] / h), PROBE_ERROR_ORDER_MIN, PROBE_ERROR_ORDER_MAX) : PROBE_ERROR_ORDER_MIN;
            prev = [h, err];
            h *= Math.pow(tol / err, 1 / q);
            err = probeErr(h);
            if (err <= tol && h > best) best = h;
        }
        return best > 0 ? best : h * Math.pow(Math.min(1, tol / err), 1 / PROBE_ERROR_ORDER_MIN);
    };
    let startStepPending = simulation.dtSeconds === undefined;
    let dt = simulation.dtSeconds !== undefined ? simulation.dtSeconds : surfaceCellTime(buffers[0]);
    let step = 1;
    let stepCountInPhase = 0;
    let time = 0;
    let coolingTimeElapsed = 0;
    let currentPhase = "heating";
// Регистры трехслойной схемы времени для оценки локальной ошибки усечения
    const idxTop = 0;
    // Середина листа по толщине (x = h/2) — кубической интерполяцией по ближайшим узлам: сетки нагрева
    // и паузы расставлены по-разному, и узел «посередине по номеру» стоит не посередине (иначе в начале
    // паузы температура середины прыгает на разницу между двумя разными точками)
    let midStencil = lagrangeStencil(gridX.x, thicknessMm / 2, 4);
    let idxBot = lastX * strideX;
    let countTimeSteps = 0;
    // Поправка на ошибку расчёта в узле (К): только в итоговых расчётах — подбору сеток нужны сырые поля
    // (до первого шага ошибки нет — начальная температура точная)
    const correctionAt = (k) => (corrected && countTimeSteps > 0 && gridErr.e ? gridErr.e.X[1][k] + gridErr.e.Y[1][k] + gridErr.e.T[1][k] : 0);
    // Перевод поля из внутренней нумерации в наружную (i·Ny + j)
    const exportNodes = (valueAt) => {
        const out = new Float64Array(size2D);
        for (let i = 0; i < Nx; i++) {
            for (let j = 0; j < Ny; j++) out[i * Ny + j] = valueAt(i * strideX + j * strideY);
        }
        return out;
    };
    const exportFieldC = (src) => exportNodes((k) => src[k] + correctionAt(k) - 273.15); // в °C, с поправкой
    let t_nm2 = 0, t_nm1 = 0, t_n = 0;
    // История BDF2: длина прошлого принятого шага и число шагов фазы без разрывов
    const useBdf2Scheme = simulation.timeScheme !== "euler";
    let prevAcceptedDt = 0;
    let smoothHistorySteps = 0;
    // Первый шаг фазы (после скачка граничных условий) — удвоением шага: шаг h считается пробно,
    // затем заново двумя шагами Эйлера по h/2; разность решений — ошибка двух полушагов по времени
    // (порядок 1: ошибка шага h вдвое больше ошибки двух полушагов). Истории для разностной оценки
    // на старте фазы нет, а производные по времени там не гладкие (температура у поверхности ~√t)
    // Подбор первого шага фазы: полный шаг h и два полушага h/2 считаются до принятия; если их
    // разность (ошибка двух полушагов) больше допуска, старт пересчитывается с шагом, найденным по
    // измеренной ошибке. Стадии: "check1" — посчитан полный шаг, "check2" — первый полушаг,
    // "retry" — новый h; затем 1 и 2 — принятие полушагов (решения берутся готовыми)
    let startProbe = null; // { stage, h, full, start, tries }
    let startProbeDoneInPhase = false;
    let probeTimeOffset = 0;
    const probeReplay = [];        // готовые полушаги: решение и разложение
    let targetStepRedone = false;  // шаг достижения цели уже пересчитан точно до цели
    let bdfHistoryTerm = new Float64Array(size2D);
// Метрики точности и производительности
    let maxPicardConvergenceErrorC = 0.0;
    let maxLinearResidual = 0.0;
    let countRejectedSteps = 0;
    let countConsecutiveRejectedSteps = 0;
    let totalPicardIterations = 0;
    let totalCpuUnits = searchCpuUnits;
    const searchRunY = autoY?.run || budget?.yRun;
    const mainCpuPredicted = searchRunY ? predictMainCpuUnits(searchRunY, nodesXMean, cfg.timeToleranceK, budget?.nodesY ?? searchRunY.Ny) : 0;
    let currentStepCpuUnits = 0;
    let heatingProfileC = null;
    let heatingXCoords = null;      // сетка по толщине конца нагрева (после неё сетка перестраивается)
    // профили 1D-столбцов в конце нагрева: столбцы, вошедшие в 2D на паузе, берут профиль конца нагрева из
    // своей 1D-истории (записывается, когда столбец проходит по журналу конец нагрева)
    const heatingReservoirC = [];
    let heatingActiveNy = 0;
    // Цель по средней при гибке: скорость нагрева в узлах в конце нагрева (К/с, наружная нумерация, heatingRateNy
    // столбцов) и наибольшая |T″| на оси (К/с²) — ошибка сдвига конца нагрева
    let heatingRateField = null, heatingRateNy = 0, heatingEndCurvature = Infinity;
    let heatingTimeSteps = 0;
    let reachedTarget = false;
    let status = null;
// Настройки логирования истории и прогресса UI
    const history = storeHistory ? {
        time: [],
        frontSurfaceC: [],
        centerC: [],
        backSurfaceC: [],
        topHeaterC: [],    // <-- ДОБАВИТЬ
        bottomHeaterC: []  // <-- ДОБАВИТЬ
    } : undefined;

    let lastLoggedTime = -1;
    // производная по времени нагрева в тех же точках и в те же моменты, что и история (до конца нагрева — 0)
    const historyRate = history && meanTargetC != null ? { frontSurfaceC: [], centerC: [], backSurfaceC: [] } : null;

    // buffer — состояние, соответствующее моменту currentAbsoluteTime (поправка — того же момента)
    // (в основном цикле это только что посчитанный шаг, а не buffers[step % 3])
    const logHistoryGlobal = (currentAbsoluteTime, force = false, buffer = null) => {
        if (!storeHistory || !history) return;
        if (history.time.length > 0 && history.time[history.time.length - 1] === currentAbsoluteTime) return;
        if (!force && (currentAbsoluteTime - lastLoggedTime < 1.0)) return;

        const currentBuffer = buffer || buffers[step % 3];
        history.time.push(currentAbsoluteTime);
        history.frontSurfaceC.push(currentBuffer[idxTop] + correctionAt(idxTop) - 273.15);
        let midK = 0;
        for (let m = 0; m < midStencil.nodes.length; m++) {
            const k = midStencil.nodes[m] * strideX;
            midK += midStencil.w[m] * (currentBuffer[k] + correctionAt(k));
        }
        history.centerC.push(midK - 273.15);
        history.backSurfaceC.push(currentBuffer[idxBot] + correctionAt(idxBot) - 273.15);
        if (historyRate) {
            const S = countTimeSteps > 0 ? gridErr.rate?.[1] : null;
            historyRate.frontSurfaceC.push(S ? S[idxTop] : 0);
            historyRate.centerC.push(S ? midStencil.nodes.reduce((sum, n, m) => sum + midStencil.w[m] * S[n * strideX], 0) : 0);
            historyRate.backSurfaceC.push(S ? S[idxBot] : 0);
        }

        // ЛОГИРОВАНИЕ ТЕМПЕРАТУРЫ ТЭНОВ:
        if (currentPhase === "heating") {
            // Если время 0, берем начальную температуру ТЭНов из bc
            const topC = (step === 1 && currentAbsoluteTime === 0)
                ? getDynamicHeaterTempK(mach.heaters[0], ambT, 0) - 273.15
                : bc.T_top_K - 273.15;
            const botC = (step === 1 && currentAbsoluteTime === 0)
                ? getDynamicHeaterTempK(mach.heaters[1], ambT, 0) - 273.15
                : bc.T_bot_K - 273.15;

            history.topHeaterC.push(topC);
            history.bottomHeaterC.push(botC);
        } else {
            // В фазе охлаждения ТЭНы отключены (прерываем линию на графике)
            history.topHeaterC.push(null);
            history.bottomHeaterC.push(null);
        }

        lastLoggedTime = currentAbsoluteTime;
    };

    logHistoryGlobal(0, true);
    // Прогресс основного расчёта: время нагрева известно из 1D-расчёта оси при подборе сетки (в 2D
    // нагрев на несколько процентов дольше — прогресс нагрева упирается в свою долю); доля нагрева —
    // по цене фаз в 1D-расчёте (узлы × шаги)
    const heatingShare = (() => {
        if (!(totalCoolingTime > 0)) return 1;
        if (!autoX) return expectedHeatingS / (expectedHeatingS + totalCoolingTime);
        const heatCost = coordinatesX.length * autoX.heatingSteps;
        const pauseCost = (coordinatesXPause || coordinatesX).length * Math.max(1, autoX.totalSteps - autoX.heatingSteps);
        return heatCost / (heatCost + pauseCost);
    })();
    // Поправка подвода тепла с поверхности на изменение температуры по ячейке: −T′·⟨∂q/∂T·(y − y_j)⟩
    // (T′ по ширине — по соседним узлам, второго порядка; у оси T′ = 0 по симметрии)
    const slopeY = (T, idx, j) => {
        const Y = gridY.y;
        if (j === 0) return 0;
        if (j === lastY) return (T[idx] - T[idx - strideY]) / (Y[j] - Y[j - 1]);
        const h0 = Y[j] - Y[j - 1], h1 = Y[j + 1] - Y[j];
        return (h0 * h0 * (T[idx + strideY] - T[idx]) + h1 * h1 * (T[idx] - T[idx - strideY])) / (h0 * h1 * (h0 + h1));
    };
    const surfaceCellCorrection = (T, idx, j, top, Tk) => {
        if (!bc.cellAverageMode || cfg.is1D) return 0;
        const slope = slopeY(T, idx, j);
        if (slope === 0) return 0;
        const T3 = Tk * Tk * Tk;
        const m = currentPhase === "heating"
            ? (top ? bc.momConvTop[j] + 4 * T3 * bc.momRadTop[j] : bc.momConvBot[j] + 4 * T3 * bc.momRadBot[j])
            : (hCooling + 4 * T3 * bc.radFactorAmbient) * bc.momGeom[j];
        return -slope * m;
    };
    const phaseTimeToleranceK = () => (currentPhase === "heating" ? cfg.heatingTimeToleranceK : cfg.timeToleranceK);
    // Порог итераций, К. У расчётов без допуска по времени (подбор сетки по толщине) — от допуска сетки
    const iterationToleranceK = () => {
        const timeToleranceK = phaseTimeToleranceK();
        return ITERATION_ERROR_SHARE * (timeToleranceK < Number.MAX_VALUE ? timeToleranceK : cfg.gridErrorXK);
    };
    let lastReportedPercent = searchPercent > 0 ? searchPercent : -PROGRESS_REPORT_STEP_PERCENT;
    const switchToCoolingPhase = () => {
        currentPhase = "cooling";
        gridErr.heatingEnd = gridErr.now;
        const currentBuffer = buffers[step % 3];
        heatingActiveNy = Ny;
        heatingProfileC = exportFieldC(currentBuffer);
        heatingXCoords = Array.from(gridX.x);
        heatingTimeSteps = countTimeSteps;
        if (gridErr.rate) {
            heatingRateField = exportNodes((k) => gridErr.rate[1][k]);
            heatingRateNy = Ny;
        }
        if (coordinatesXPause) {
            remeshX(coordinatesXPause);
            midStencil = lagrangeStencil(gridX.x, thicknessMm / 2, 4);
        }
        if (gridErr.e) for (const k of trackXPhase ? ["P", "Q"] : ["P"]) for (const layer of gridErr.e[k]) layer.fill(0);
        // ошибка перестройки сетки — пауза (её сетка), не нагрев
        if (trackXPhase && gridErr.remeshErr) for (const layer of gridErr.e.Q) for (let idx = 0; idx < size2D; idx++) layer[idx] += gridErr.remeshErr[idx];
        gridErr.decayRate = NaN;
        stepCountInPhase = 0;
        t_nm2 = 0;
        t_nm1 = 0;
        t_n = 0;
        // Граничные условия меняются скачком — BDF2 перезапускается с шага Эйлера
        prevAcceptedDt = 0;
        smoothHistorySteps = 0;
        startProbe = null;
        startProbeDoneInPhase = false;
        dt = surfaceCellTime(buffers[step % 3]);
        startStepPending = true;
        countConsecutiveRejectedSteps = 0;
        currentStepCpuUnits = 0;
        logHistoryGlobal(time + coolingTimeElapsed, true);
    };
    let { invDxH, invDxL, invDxR } = gridX;
    let { invDyH, invDyL, invDyR } = gridY;

    // --- 7.4a. Динамическая ширина области: внешние 1D-столбцы и рост 2D-области ---
    // Внешние столбцы нумеруются от края зоны нагрева (0). reservoir[c] — профиль по толщине столбца c (К) без
    // боковой теплопроводности. Нужен он только у края 2D-области и в момент входа столбца в 2D, поэтому
    // столбцы не считаются на каждом шаге: принятые шаги пишутся в журнал, и столбец проходит по журналу (той
    // же схемой и теми же шагами, что 2D — его вход в 2D не вносит разницы схем) только когда становится нужен.
    // outerColumn[j] — номер внешнего столбца у 2D-столбца j (−1 — узел зоны нагрева).
    const outerY = [], outerBc = [], reservoir = [], reservoirPrev = [];
    const reservoirAt = [];             // сколько записей журнала столбец уже прошёл
    const reservoirGrid = [];           // на какой сетке по толщине его профиль
    // журнал принятых шагов: шаг матрицы dtR (у BDF2 — dt/a0), добавка истории histF·E(n)−E(n−1),
    // доля шага alpha (шаг точно до цели), время конца шага (граничные условия нагрева), фаза, сетка
    const stepLog = [];
    // сетки по толщине (0 — нагрева, 1 — паузы) и перенос профиля с сетки нагрева на сетку паузы
    const columnGrids = [{ invDxH, invDxL, invDxR, Nx }];
    let remapColumn = null;
    const outerColumn = activeY.map(() => -1);
    let domainLimitReached = false;
    const addOuterColumn = (y) => {
        outerY.push(y);
        outerBc.push(createBoundaryContext(mach, material, gridFromCoordinatesY([y, y + 1]), ambient));
        reservoir.push(new Float64Array(columnGrids[0].Nx).fill(initTK));
        reservoirPrev.push(new Float64Array(columnGrids[0].Nx).fill(initTK));
        reservoirAt.push(0);
        reservoirGrid.push(0);
        heatingReservoirC.push(null);
    };
    if (planY) {
        addOuterColumn(planY.zoneEndMm);    // край зоны нагрева
        outerColumn[outerColumn.length - 1] = 0;
    }

    // Один шаг 1D-столбца c (прогонка по толщине, итерации по нелинейности)
    const advanceColumn = (c, g, e) => {
        const n = g.Nx, last = n - 1;
        const Told = reservoir[c], Tprev = reservoirPrev[c];
        const resA = new Float64Array(n), resB = new Float64Array(n), resC = new Float64Array(n), resR = new Float64Array(n);
        const resHist = new Float64Array(n);
        const heating = e.phase === "heating", bcOut = outerBc[c];
        if (heating) updateBoundaryContextForTime(bcOut, e.t);
        for (let i = 0; i < n; i++) {
            const props = matModel.get(Told[i] - 273.15, Tprev[i] - 273.15);
            resHist[i] = e.histF > 0 ? e.histF * props.density * props.cp * (Told[i] - Tprev[i]) : 0;
        }
        const resT = Float64Array.from(Told);
        for (let it = 0; it < MAX_PICARD_ITERATIONS; it++) {
            for (let i = 0; i < n; i++) {
                const Tk = resT[i];
                const props = matModel.get(Tk - 273.15, Told[i] - 273.15);
                const volHeatCap = props.density * props.cp;
                const dtk = e.dtR * props.k;
                let a = 0, cc = 0, b = volHeatCap, r = Told[i] * volHeatCap + resHist[i];
                if (i > 0 && i < last) {
                    a = -dtk * g.invDxH[i] * g.invDxL[i];
                    cc = -dtk * g.invDxH[i] * g.invDxR[i];
                    b -= a + cc;
                } else {
                    const top = i === 0;
                    const coeffNext = dtk * g.invDxH[i] * (top ? g.invDxR[i] : g.invDxL[i]);
                    if (top) cc = -coeffNext; else a = -coeffNext;
                    b += coeffNext;
                    const T2 = Tk * Tk, T3 = T2 * Tk, T4 = T2 * T2;
                    let q, dq;
                    if (heating) {
                        const f = top ? bcOut.viewFactorsTop[0] : bcOut.viewFactorsBot[0];
                        const hConv = top ? bcOut.precalcConvTopH[0] : bcOut.precalcConvBotH[0];
                        const air = top ? bcOut.precalcConvTopAir[0] : bcOut.precalcConvBotAir[0];
                        const radBase = top ? bcOut.radFactorTopBase : bcOut.radFactorBotBase;
                        const heaterK4 = top ? bcOut.T_top_K_4 : bcOut.T_bot_K_4;
                        const loss = top ? bcOut.radLossTop[0] : bcOut.radLossBot[0];
                        const envK4 = top ? bcOut.envTopK4[0] : bcOut.envBotK4[0];
                        q = hConv * (air - Tk) + radBase * f * (heaterK4 - T4) + loss * (envK4 - T4);
                        dq = -hConv - 4 * (radBase * f + loss) * T3;
                    } else {
                        q = hCooling * (bcOut.ambientTemperatureK - Tk) + bcOut.radFactorAmbient * (bcOut.surroundingsK_4 - T4);
                        dq = -hCooling - 4 * bcOut.radFactorAmbient * T3;
                    }
                    b -= e.dtR * g.invDxH[i] * dq;
                    r += e.dtR * g.invDxH[i] * (q - dq * Tk);
                }
                resA[i] = a; resB[i] = b; resC[i] = cc; resR[i] = r;
            }
            for (let i = 1; i < n; i++) {
                const m = resA[i] / resB[i - 1];
                resB[i] -= m * resC[i - 1];
                resR[i] -= m * resR[i - 1];
            }
            let next = resR[last] / resB[last];
            let maxDelta = Math.abs(next - resT[last]);
            resT[last] = next;
            for (let i = last - 1; i >= 0; i--) {
                next = (resR[i] - resC[i] * resT[i + 1]) / resB[i];
                maxDelta = Math.max(maxDelta, Math.abs(next - resT[i]));
                resT[i] = next;
            }
            totalCpuUnits += n * (ASSEMBLY_COST_PER_NODE + 8);
            if (maxDelta < iterationToleranceK()) break;
        }
        Tprev.set(Told);
        for (let i = 0; i < n; i++) Told[i] += e.alpha * (resT[i] - Told[i]);
    };
    // Довести столбец c по журналу до текущего шага: перед первым шагом паузы — запомнить профиль конца
    // нагрева (для выдачи), при переходе на сетку паузы — перенести на неё
    const catchUpColumn = (c) => {
        const keepHeatingEnd = () => {
            if (!heatingReservoirC[c]) heatingReservoirC[c] = Array.from(reservoir[c], (v) => v - 273.15);
        };
        for (let k = reservoirAt[c]; k < stepLog.length; k++) {
            const e = stepLog[k];
            if (e.phase === "cooling") keepHeatingEnd();
            if (e.grid !== reservoirGrid[c]) {
                reservoir[c] = remapColumn(reservoir[c]);
                reservoirPrev[c] = remapColumn(reservoirPrev[c]);
                reservoirGrid[c] = e.grid;
            }
            advanceColumn(c, columnGrids[e.grid], e);
        }
        reservoirAt[c] = stepLog.length;
        keepHeatingEnd(); // журнал кончается концом нагрева
        if (reservoirGrid[c] !== columnGrids.length - 1) {
            reservoir[c] = remapColumn(reservoir[c]);
            reservoirPrev[c] = remapColumn(reservoirPrev[c]);
            reservoirGrid[c] = columnGrids.length - 1;
        }
    };
    const logStep = (dtR, histF, alpha) => {
        stepLog.push({ dtR, histF, alpha, t: time, phase: currentPhase, grid: columnGrids.length - 1 });
    };

    // Добавить в 2D внешний столбец c: перестройка раскладки и перенос полей
    // newBuf — номер слоя только что принятого шага: ему — текущий профиль 1D-столбца, прошлым — прошлый
    const addColumn = (c, newBuf) => {
        const oldNy = Ny, oSX = strideX, oSY = strideY;
        const oldBuffers = buffers;
        activeY.push(outerY[c]);
        outerColumn.push(c);
        Ny = activeY.length;
        size2D = Nx * Ny;
        bandAlongX = Nx < Ny;
        strideX = bandAlongX ? 1 : Ny;
        strideY = bandAlongX ? Nx : 1;
        bandWidth = bandAlongX ? Nx : Ny;
        abRowStride = bandWidth * 2 + 1;
        lead = bandWidth;
        lastY = Ny - 1;
        gridY = gridFromCoordinatesY(activeY);
        ({ invDyH, invDyL, invDyR } = gridY);
        // Поля всех трёх временных слоёв; новый столбец — из его 1D-истории
        buffers = oldBuffers.map((ob, bi) => {
            const nb = new Float64Array(size2D);
            const col = bi === newBuf ? reservoir[c] : reservoirPrev[c];
            for (let i = 0; i < Nx; i++) {
                for (let j = 0; j < oldNy; j++) nb[i * strideX + j * strideY] = ob[i * oSX + j * oSY];
                nb[i * strideX + lastY * strideY] = col[i];
            }
            return nb;
        });
        remapGridErrorFields(oSX, oSY, oldNy);
        matrixA = new Float64Array(size2D * abRowStride);
        matrixLU = new Float64Array(size2D * abRowStride);
        luHeatCap = new Float64Array(size2D);
        chordResidual = new Float64Array(size2D);
        rhsVec = new Float64Array(size2D);
        solverX = new Float64Array(size2D);
        origDiag = {
            c: new Float64Array(size2D), w: new Float64Array(size2D), e: new Float64Array(size2D),
            n: new Float64Array(size2D), s: new Float64Array(size2D)
        };
        precalc = precomputeSolverIndices(size2D, bandWidth);
        bc = createBoundaryContext(mach, material, gridY, ambient, true);
        if (currentPhase === "heating") updateBoundaryContextForTime(bc, time);
        CHORD_PASS_CPU_COST = chordPassCost(size2D, bandWidth);
        PICARD_PASS_CPU_COST = picardPassCost(size2D, bandWidth);
        MAX_ALLOWED_STEP_CPU_UNITS = PICARD_PASS_CPU_COST * 40;
        idxBot = lastX * strideX;
        bdfHistoryTerm = new Float64Array(size2D);
    };

    // Перестройка сетки по толщине (конец нагрева → пауза). Поля переносятся кубической интерполяцией
    // Лагранжа по 4 ближайшим узлам старой сетки; ошибка самой интерполяции — разность с интерполяцией
    // по 5 узлам (на порядок точнее) — добавляется к ошибке сетки по толщине. Внешние 1D-столбцы
    // переносятся так же, когда проходят по журналу конец нагрева; профиль конца нагрева остаётся на
    // своей сетке
    const remeshX = (newCoords) => {
        const oldX = gridX.x, oSX = strideX, oSY = strideY;
        const s4 = Array.from(newCoords, (xq) => lagrangeStencil(oldX, xq, 4));
        const s5 = Array.from(newCoords, (xq) => lagrangeStencil(oldX, xq, Math.min(5, oldX.length)));
        const at = (st, get) => { let v = 0; for (let m = 0; m < st.nodes.length; m++) v += st.w[m] * get(st.nodes[m]); return v; };
        const Tcur = buffers[step % 3];
        Nx = newCoords.length;
        lastX = Nx - 1;
        gridX = gridFromCoordinatesX(newCoords);
        ({ invDxH, invDxL, invDxR } = gridX);
        size2D = Nx * Ny;
        bandAlongX = Nx < Ny;
        strideX = bandAlongX ? 1 : Ny;
        strideY = bandAlongX ? Nx : 1;
        bandWidth = bandAlongX ? Nx : Ny;
        abRowStride = bandWidth * 2 + 1;
        lead = bandWidth;
        const remapField = (ob) => {
            const nb = new Float64Array(size2D);
            for (let j = 0; j < Ny; j++) {
                for (let i = 0; i < Nx; i++) nb[i * strideX + j * strideY] = at(s4[i], (n) => ob[n * oSX + j * oSY]);
            }
            return nb;
        };
        if (gridErr.e) {
            const interpErr = new Float64Array(size2D);
            for (let j = 0; j < Ny; j++) {
                for (let i = 0; i < Nx; i++) {
                    const get = (n) => Tcur[n * oSX + j * oSY];
                    interpErr[i * strideX + j * strideY] = at(s5[i], get) - at(s4[i], get);
                }
            }
            for (const k of ERROR_FIELDS) gridErr.e[k] = gridErr.e[k].map(remapField);
            for (const layer of gridErr.e.X) for (let idx = 0; idx < size2D; idx++) layer[idx] += interpErr[idx];
            gridErr.remeshErr = interpErr;
            gridErr.m = null; // смещения ячеек новой сетки считаются заново (mReset)
            gridErr.layers = gridErr.layers ? gridErr.layers.map(remapField) : null;
            if (gridErr.rate) gridErr.rate = gridErr.rate.map(remapField);
            gridErr.rhs = gridErr.sol = null;
        }
        gridErr.planX = null;
        gridErr.planY = null;
        gridErr.mReset = true;
        gridErr.carryOnly = null;
        buffers = buffers.map(remapField);
        // 1D-столбцы переносятся, когда проходят по журналу конец нагрева
        remapColumn = (col) => Float64Array.from(newCoords, (_, i) => at(s4[i], (n) => col[n]));
        columnGrids.push({ invDxH, invDxL, invDxR, Nx });
        matrixA = new Float64Array(size2D * abRowStride);
        matrixLU = new Float64Array(size2D * abRowStride);
        luHeatCap = new Float64Array(size2D);
        chordResidual = new Float64Array(size2D);
        rhsVec = new Float64Array(size2D);
        solverX = new Float64Array(size2D);
        origDiag = {
            c: new Float64Array(size2D), w: new Float64Array(size2D), e: new Float64Array(size2D),
            n: new Float64Array(size2D), s: new Float64Array(size2D)
        };
        precalc = precomputeSolverIndices(size2D, bandWidth);
        CHORD_PASS_CPU_COST = chordPassCost(size2D, bandWidth);
        PICARD_PASS_CPU_COST = picardPassCost(size2D, bandWidth);
        MAX_ALLOWED_STEP_CPU_UNITS = PICARD_PASS_CPU_COST * 40;
        idxBot = lastX * strideX;
        bdfHistoryTerm = new Float64Array(size2D);
        // Перестройка: интерполяция полей ≈ подстановка с готовыми весами на узел
        totalCpuUnits += size2D * (ASSEMBLY_COST_PER_NODE + 9 * ERROR_FIELDS.length);
    };

    // Допуск — допустимая ошибка сетки по ширине: обрезка области — та же погрешность по ширине, но
    // в выходных точках (ось, граница зоны — не дальше конца зоны нагрева), а не на краю. Ошибка
    // обрезки живёт в краевой полуячейке (ширина dŷ) лишь пока край стоит на месте: с новым столбцом
    // она перестаёт расти и дальше расплывается как начальное возмущение «массой» δ·dŷ. До точки на
    // расстоянии d за время t доходит δ·dŷ·G(d, t), G — функция Грина теплопроводности по ширине
    // (×2 — отражение от оси симметрии): G = exp(−d²/4at)/√(4πat), наибольшая при t = d²/2a и равна
    // 1/(d·√(2πe)); t — не больше времени до последнего результата (конец паузы). Отсюда допустимое
    // отклонение края — допуск, делённый на это ослабление (но не больше 1: дальше края ошибка не
    // растёт). Задан целью, а не текущей оценкой: область растёт одинаково в расчётах подбора и в основном
    const edgeDiffusivity = () => {
        const TK = buffers[step % 3][lastY * strideY];
        const props = matModel.get(TK - 273.15, TK - 273.15);
        return props.k / (props.density * props.cp);
    };
    const edgeInfluence = () => {
        const d = (activeY[activeY.length - 1] - planY.zoneEndMm) * 1e-3;
        if (!(d > 0)) return 1;
        const tLeft = (currentPhase === "heating" ? Math.max(0, expectedHeatingS - time) + totalCoolingTime : Math.max(0, totalCoolingTime - coolingTimeElapsed));
        if (!(tLeft > 0)) return 0;
        const a = edgeDiffusivity();
        const t = Math.min(tLeft, d * d / (2 * a));
        const green = Math.exp(-d * d / (4 * a * t)) / Math.sqrt(4 * Math.PI * a * t);
        return Math.min(1, 2 * gridY.dyHat[lastY] * 1e-3 * green);
    };

    // Боковое тепло дошло до края (2D-край отличается от своего 1D-двойника больше допуска) — в 2D
    // добавляются следующие столбцы. Сколько: за неявный шаг dt отклонение проходит за край на расстояние s
    // ослабленным как exp(−s/√(a·dt)), поэтому область продлевается на s = √(a·dt)·ln(отклонение/допуск) — иначе
    // при крупных шагах (долгий нагрев) тепло обгоняло бы рост области. Двойник края идёт по журналу каждый
    // шаг, новый столбец догоняет журнал в момент входа в 2D.
    // Каждый сдвиг края оставляет в поле свою ошибку обрезки, и они складываются. Поэтому допуск — на весь
    // расчёт, а краю — его доля по времени, что он стоит на месте (как у шага по времени): сумма не больше допуска
    let edgeSinceS = 0;
    const growDomainIfNeeded = (T, newBuf, dtStep) => {
        const edge = outerY.length - 1;
        catchUpColumn(edge);
        let deviation = 0;
        for (let i = 0; i < Nx; i++) {
            deviation = Math.max(deviation, Math.abs(T[i * strideX + lastY * strideY] - reservoir[edge][i]));
        }
        const edgeErrorK = deviation * edgeInfluence(), stepLengthMm = 1000 * Math.sqrt(edgeDiffusivity() * dtStep);
        const now = time + coolingTimeElapsed;
        const errorAtShareK = edgeErrorK * (expectedHeatingS + totalCoolingTime) / (now - edgeSinceS);
        let c = edge, beyondK = errorAtShareK;  // beyondK — та часть, что пройдёт дальше столбца c
        while (beyondK > growthToleranceK) {
            if (Ny >= MAX_NODES_Y) {
                domainLimitReached = true;
                return;
            }
            addOuterColumn(planY.nextOuterMm(outerY[c]));
            edgeSinceS = now;
            c++;
            catchUpColumn(c);
            addColumn(c, newBuf);
            beyondK = errorAtShareK * Math.exp(-(outerY[c] - outerY[edge]) / stepLengthMm);
        }
    };

// --- 7.4b. Ошибка расчёта: уравнение переноса ошибки ---
    // Ошибка e = T(точное) − T(расчёт) подчиняется тому же уравнению теплопроводности, что и сама
    // температура, с источником — невязкой схемы. Источники считаются по самому решению:
    //  - сетка по толщине X и по ширине Y: по кубической реконструкции через 4 соседних узла
    //    (по ширине — зеркально через ось) — поток через грани ячейки (точный k(T)·dT/dn минус
    //    разностный), среднее по ячейке минус узловое значение, по ширине ещё подвод тепла
    //    с поверхности (интеграл по ячейке минус значение в узле);
    //  - шаг по времени: локальная ошибка BDF2 (C·dt³·E‴/c) или неявного Эйлера (−dt²/2·E″/c) в каждом
    //    узле — по энтальпии E, для которой записана схема (c — теплоёмкость шага), производные по
    //    времени — по разделённым разностям последних слоёв; первый шаг фазы
    //    (сразу после скачка граничных условий, истории ещё нет) — удвоением шага: разность решения
    //    двумя полушагами и пробного решения одним шагом;
    //  - шаг достижения цели: поле на нём — линейная интерполяция между слоями, её ошибка
    //    −α(1−α)/2·dt²·T″.
    // Схема записана для запаса тепла E(T), поэтому и ошибка входит в неё как прирост запаса C·e, причём у
    // каждого слоя по времени своя теплоёмкость C (при стекловании она скачком растёт), а смещение ячейки —
    // разность запасов тепла (среднего по ячейке и узлового).
    // e переносится той же матрицей шага (уже разложенной LU): ошибка копится и выравнивается
    // теплопроводностью, как в реальности. Три части (X, Y, время) ведутся отдельно. Итог — там и тогда, где
    // модель выдаёт результат: на оси y = 0 и на границе зоны гибки (изотерма T min формования) в конце
    // нагрева и в конце паузы. Отсюда же ошибка в единицах результата: время прогрева δt = −e/(dT/dt) в
    // момент достижения цели, граница зоны δy = e/|dT/dy|
    const ERROR_PARTS = ["X", "Y", "T"];
    // Ошибка шага раскладывается по степеням dt: T содержит два первых члена, D — отдельно второй. Второй — на
    // порядок меньше, и по нему — остаток после вычитания T. Знак D меняется (при колебаниях ТЭНов), и
    // случайно близкое к нулю значение не означает точного расчёта, поэтому остаток M — огибающая |D|:
    // наибольшее значение, которого D достигала, с тем же затуханием, что и сама ошибка
    // P — ошибка по времени, набранная только в текущей фазе (переносится так же, как T, в начале фазы
    // нуль; в нагреве это сама T, отдельно она ведётся только в паузе). По её затуханию регулятор шага
    // оценивает ослабление ошибок своих шагов: у ошибки, пришедшей из прошлой фазы, другая форма (на паузе —
    // медленно затухающая ошибка нагрева в толще против быстро затухающей ошибки остывания у поверхности),
    // и её затухание к шагам фазы не относится
    // Q — то же для ошибки по толщине (только в расчётах подбора: планировщику нужна доля, пришедшая
    // из нагрева, — она зависит от сетки нагрева, а набранная в паузе — от сетки паузы)
    const trackXPhase = simulation.exportErrorFields === true;
    const ERROR_FIELDS = [...ERROR_PARTS, "D", "M", "P", ...(trackXPhase ? ["Q"] : [])];
    const gridErr = {
        planX: null, planY: null,
        e: null,          // по частям: [e(n−1), e(n)]
        m: null,          // смещение ячейки по X и Y (средний запас тепла минус узловой, Дж/м³): [m(n−1), m(n)]
        layers: null,     // T(n−1), T(n−2) — для производных по времени
        rate: null,       // производная поля по времени нагрева: [S(n−1), S(n)] (meanTargetC)
        d3: null,         // третья производная энтальпии по времени на прошлом шаге — для члена следующего порядка
        newColumns: [],   // столбцы, у которых ещё нет своих слоёв истории: { j, wait — сколько шагов ждать }
        rhs: null, sol: null,
        now: null,        // на текущий момент
        heatingEnd: null, // снимок в конце нагрева
        heatingTime: null // ошибка времени прогрева, с
    };
    // XSurf — ошибка по толщине на поверхности (граница зоны гибки — на поверхности, самый холодный слой),
    // YAxis / YZone — ошибка по ширине на оси и на границе зоны: по ним модель делит общую цель
    const emptyOutputs = () => ({ X: 0, Y: 0, T: 0, bound: 0, zoneMm: 0, XSurf: 0, YAxis: 0, YZone: 0, zonePosMm: NaN, zoneShiftMm: 0, axisMean: null });
    const gridErrorResult = () => {
        const b = gridErr.now || emptyOutputs();
        const a = gridErr.heatingEnd;
        const r = { ...b };
        if (a) for (const k of Object.keys(r)) if (typeof r[k] === "number" && k !== "zonePosMm" && k !== "zoneShiftMm") r[k] = Math.max(a[k], b[k]);
        // ошибка по толщине отдельно в конце нагрева и в конце расчёта (для подбора сеток по фазам)
        r.XHeatingEnd = a ? a.X : b.X;
        r.XEnd = b.X;
        r.heatingTimeErrorS = gridErr.heatingTime ? gridErr.heatingTime.seconds : null;
        // части ошибки времени нагрева (с) и положения границы зоны (мм) — для интерфейса
        const ht = gridErr.heatingTime;
        r.heatingTimeParts = ht && ht.rateKps > 0 ? { thicknessS: ht.X / ht.rateKps, widthS: ht.Y / ht.rateKps, timeS: ht.T / ht.rateKps } : null;
        const zoneWorst = a && a.zoneMm > b.zoneMm ? a : b;
        r.zoneParts = zoneWorst.zoneParts || null;
        // худшая точка — из снимка с наибольшей оценкой
        const fromA = a && a.bound > b.bound;
        const w = (fromA ? a : b).worst;
        r.worst = w ? { ...w, moment: a ? (fromA ? "heatingEnd" : "bend") : (totalCoolingTime > 0 ? "bend" : "heatingEnd") } : null;
        // граница зоны — тоже с поправкой
        if (corrected) r.zonePosMm = Math.max(0, r.zonePosMm + r.zoneShiftMm); // не дальше оси
        return r;
    };
    // Ошибка расчёта в долях допуска: во столько раз уплотняется план сеток, если больше 1
    // meanErrorShare — то же для средней температуры при гибке (цель FORMING_CENTER_TARGET)
    const errorToToleranceRatio = (meanErrorShare) => {
        const snapshots = [gridErr.heatingEnd, gridErr.now].filter(Boolean), ht = gridErr.heatingTime;
        return Math.max(
            ...snapshots.map((o) => o.bound / limits.temperatureK),
            ht && limits.timeS > 0 ? combinedError(ht.X, ht.Y, ht.T) / heatingTimeLimitK(limits.timeS, ht.rateKps) : 0,
            meanErrorShare
        );
    };
    const formingBoundaryK = (Number.isFinite(material.minFormingTemp) ? material.minFormingTemp : material.glassTransitionTemp) + 273.15;
    const GAUSS2 = [0.5 - 0.5 / Math.sqrt(3), 0.5 + 0.5 / Math.sqrt(3)];

    // План реконструкции по одной оси: для каждой ячейки — точки Гаусса (интеграл по ячейке),
    // правая и левая грани; для каждой точки — 4 узла и веса Лагранжа для значения и производной
    // kinks — изломы граничных условий: интегрирование по ячейке делится в них (квадратура Гаусса точна
    // только на гладких участках)
    const buildReconstructionPlan = (coords, mirrorAtStart, endMm, skipLast, kinks = []) => {
        const n = coords.length;
        const pts = [];
        const cellFirst = new Int32Array(n + 1), cellWidth = new Float64Array(n);
        for (let c = 0; c < n; c++) {
            cellFirst[c] = pts.length;
            if (c >= n - skipLast) continue;
            const lo = c === 0 ? coords[0] : 0.5 * (coords[c - 1] + coords[c]);
            const hi = c === n - 1 ? endMm : 0.5 * (coords[c] + coords[c + 1]);
            cellWidth[c] = hi - lo;
            for (const [a0, b0] of [[lo, coords[c]], [coords[c], hi]]) {
                const cuts = [a0, ...kinks.filter((k) => k > a0 && k < b0), b0];
                for (let q = 0; q + 1 < cuts.length; q++) {
                    const a = cuts[q], b = cuts[q + 1];
                    if (b - a <= 0) continue;
                    for (const g of GAUSS2) pts.push({ pos: a + (b - a) * g, w: 0.5 * (b - a), kind: 0 });
                }
            }
            if (c < n - 1) pts.push({ pos: hi, w: 0, kind: 1 });
            if (c > 0) pts.push({ pos: lo, w: 0, kind: 2 });
        }
        cellFirst[n] = pts.length;
        const P = pts.length;
        const node = new Int32Array(P * 4), wV = new Float64Array(P * 4), wD = new Float64Array(P * 4);
        const weight = new Float64Array(P), kind = new Uint8Array(P), pos = new Float64Array(P);
        const ys = new Float64Array(4);
        for (let p = 0; p < P; p++) {
            const { pos: y, w, kind: kd } = pts[p];
            weight[p] = w; kind[p] = kd; pos[p] = y;
            let k = 0;
            while (k < n - 2 && coords[k + 1] < y) k++;
            let s = k - 1;
            if (s + 3 > n - 1) s = n - 4;
            if (!mirrorAtStart && s < 0) s = 0;
            for (let m = 0; m < 4; m++) {
                const kk = s + m;
                ys[m] = kk < 0 ? 2 * coords[0] - coords[-kk] : coords[kk];
                node[p * 4 + m] = Math.abs(kk);
            }
            for (let a = 0; a < 4; a++) {
                let L = 1, dL = 0;
                for (let b = 0; b < 4; b++) {
                    if (b === a) continue;
                    let prod = 1 / (ys[a] - ys[b]);
                    for (let c = 0; c < 4; c++) if (c !== a && c !== b) prod *= (y - ys[c]) / (ys[a] - ys[c]);
                    dL += prod;
                    L *= (y - ys[b]) / (ys[a] - ys[b]);
                }
                wV[p * 4 + a] = L;
                wD[p * 4 + a] = dL;
            }
        }
        return { n, cellFirst, cellWidth, node, wV, wD, weight, kind, pos };
    };
    const boundaryKinksY = cfg.is1D ? [] : mach.heaters.flatMap((h) => { const z = getConvectionZone(h); return [z.halfWidthMm, z.transitionEndMm, ...viewFactorKinks(getHeaterGeometry(h))]; }).sort((p, q) => p - q);
    const buildPlanY = () => {
        const plan = buildReconstructionPlan(gridY.y, true, 0, 2, boundaryKinksY);
        const subY = [];
        const subIndex = new Int32Array(plan.kind.length).fill(-1);
        for (let p = 0; p < plan.kind.length; p++) if (plan.kind[p] === 0) { subIndex[p] = subY.length; subY.push(plan.pos[p]); }
        plan.subIndex = subIndex;
        plan.bcSub = subY.length >= 2 ? createBoundaryContext(mach, material, gridFromCoordinatesY(subY), ambient) : null;
        gridErr.planY = plan;
    };
    const surfaceFluxAt = (B, s, top, Tk) => {
        const T4 = Tk * Tk * Tk * Tk;
        if (currentPhase === "heating") {
            return top
                ? B.precalcConvTopH[s] * (B.precalcConvTopAir[s] - Tk) + B.radFactorTopBase * B.viewFactorsTop[s] * (B.T_top_K_4 - T4) + B.radLossTop[s] * (B.envTopK4[s] - T4)
                : B.precalcConvBotH[s] * (B.precalcConvBotAir[s] - Tk) + B.radFactorBotBase * B.viewFactorsBot[s] * (B.T_bot_K_4 - T4) + B.radLossBot[s] * (B.envBotK4[s] - T4);
        }
        return hCooling * (B.ambientTemperatureK - Tk) + B.radFactorAmbient * (B.surroundingsK_4 - T4);
    };
    // Невязка вдоль одной линии узлов (столбец по толщине или строка по ширине): источник и смещение
    // ячейки для узла c линии. Индекс узла c в поле — base + c·stride
    // результат — в r4Value / r4Deriv (без выделения массива на каждую точку: вызывается для каждой
    // точки реконструкции каждого узла на каждом шаге)
    // (типизированный массив, а не переменные замыкания: те хранили бы каждое число отдельным объектом)
    const r4Out = new Float64Array(2);
    const r4 = (T, plan, p, base, stride) => {
        let v = 0, d = 0;
        for (let m = 0; m < 4; m++) {
            const Tm = T[base + plan.node[p * 4 + m] * stride];
            v += plan.wV[p * 4 + m] * Tm;
            d += plan.wD[p * 4 + m] * Tm;
        }
        r4Out[0] = v;
        r4Out[1] = d;
    };
    const kAt = (TK) => matModel.get(TK - 273.15, TK - 273.15).k;
    const remapGridErrorFields = (oSX, oSY, oldNy) => {
        gridErr.planY = null;
        if (!gridErr.e) return;
        const remap = (ob) => {
            const nb = new Float64Array(size2D);
            for (let i = 0; i < Nx; i++) for (let j = 0; j < oldNy; j++) nb[i * strideX + j * strideY] = ob[i * oSX + j * oSY];
            return nb;
        };
        for (const k of ERROR_FIELDS) gridErr.e[k] = gridErr.e[k].map(remap);
        for (const k of ["X", "Y"]) gridErr.m[k] = gridErr.m[k].map(remap);
        // слои истории — тоже; у нового столбца её нет: временной источник в нём не считается,
        // пока не накопятся свои слои (2 шага). В остальной области он считается как обычно
        gridErr.layers = gridErr.layers ? gridErr.layers.map(remap) : null;
        if (gridErr.rate) gridErr.rate = gridErr.rate.map(remap);
        if (gridErr.d3?.field) gridErr.d3.field = remap(gridErr.d3.field);
        for (let j = oldNy; j < Ny; j++) gridErr.newColumns.push({ j, wait: 2 });
        gridErr.rhs = gridErr.sol = null;
    };
    const allocErrorFields = (Told) => {
        const z = () => new Float64Array(size2D);
        if (!gridErr.e) {
            gridErr.e = { X: [z(), z()], Y: [z(), z()], T: [z(), z()], D: [z(), z()], M: [z(), z()], P: [z(), z()] };
            if (trackXPhase) gridErr.e.Q = [z(), z()];
        }
        if (!gridErr.m) gridErr.m = { X: [z(), z()], Y: [z(), z()] };
        if (!gridErr.layers) gridErr.layers = [Float64Array.from(Told), Float64Array.from(Told)];
        if (!gridErr.rhs) {
            gridErr.rhs = { X: z(), Y: z(), T: z(), D: z(), M: z(), P: z(), Q: trackXPhase ? z() : null };
            gridErr.sol = { X: z(), Y: z(), T: z(), D: z(), M: z(), P: z(), Q: trackXPhase ? z() : null };
            gridErr.mNew = { X: z(), Y: z() };
            gridErr.offsetK = { X: z(), Y: z() }; // то же смещение в кельвинах — для перекрёстного члена
        }
    };
    // Следующий член ошибки шага BDF2. Ошибка шага точно равна coef·h2³·6·E[t₁, t₁, t₀, t₋₁] (разделённая
    // разность с двойным узлом в конце шага), а считается по четырём последним слоям: coef·h2³·6·E[t₁, t₀, t₋₁,
    // t₋₂]. Разница — (t₁ − t₋₂)·E[t₁, t₁, t₀, t₋₁, t₋₂], и четвёртая разность берётся по изменению третьей за
    // шаг: (E‴ₙ − E‴ₙ₋₁)/(6·(t₁ − t₋₃)). Ничего не подбирается.
    // Начало фазы: у первого шага (удвоение, неявный Эйлер) следующий член — H³/6·E‴ (H — весь шаг пробы), он
    // известен шагом позже; у первого шага BDF2 четвёртая разность — тоже шагом позже. Оба добавляются, когда
    // становятся известны
    const nextOrderSource = (timeSpec) => {
        const bdf2 = timeSpec?.kind === "bdf2", past = gridErr.d3?.phase === currentPhase ? gridErr.d3 : null;
        if (!bdf2) return { at: () => 0, history: () => (timeSpec?.kind === "given" ? { phase: currentPhase, afterProbe: true } : null) };
        const { h2, h1, h0, coef } = timeSpec, field = new Float64Array(size2D);
        const afterProbe = past?.afterProbe === true, probeFactor = (h1 + h0) ** 3 / 6;
        const span = h2 + h1 + h0, own = coef * h2 * h2 * h2 * span;
        const factor = past?.field ? (own + past.pending) / (span + past.h0) : 0;
        return {
            at: (idx, j, d3) => {
                field[idx] = d3;
                if (afterProbe) return probeFactor * d3;
                return past?.field && j < past.ny ? factor * (d3 - past.field[idx]) : 0;
            },
            history: (ny) => ({ phase: currentPhase, field, h0, ny, pending: afterProbe ? own : 0 })
        };
    };
    // timeSpec: { kind: "bdf2" | "euler" | "given" | null, h2, h1, h0, coef } — схема и шаги последних слоёв
    // target:   { alpha, fullT, rateKps, criticalIdx } — шаг, на котором достигнута цель
    const advanceGridError = (Tout, Told, tNew, dtStepNow, historyFactor, timeSpec, target) => {
        if (Nx < 4) return;
        const useY = !cfg.is1D && Ny >= 4;
        if (!gridErr.planX) gridErr.planX = buildReconstructionPlan(gridX.x, false, thicknessMm, 0);
        if (useY && (!gridErr.planY || gridErr.planY.n !== Ny)) buildPlanY();
        allocErrorFields(Told);
        const T = target ? target.fullT : Tout; // источники — по решению полного шага
        const PX = gridErr.planX, PY = useY ? gridErr.planY : null;
        if (PY && PY.bcSub && currentPhase === "heating") updateBoundaryContextForTime(PY.bcSub, tNew);
        const X = gridX.x, Y = gridY.y;
        const E = gridErr.e, Mf = gridErr.m, R = gridErr.rhs, MN = gridErr.mNew, offsetK = gridErr.offsetK;
        // после перестройки сетки смещения прошлого слоя считаются заново — на новой сетке (разница смещений
        // старых и новых ячеек ушла бы в ошибку как источник)
        const mReset = gridErr.mReset;
        // смещение ячейки прошлого слоя по запасу тепла: среднее по точкам ячейки минус узел
        const pastOffset = (plan, c, base, stride, idx) => {
            let sum = 0;
            for (let p = plan.cellFirst[c]; p < plan.cellFirst[c + 1]; p++) {
                if (plan.kind[p] !== 0) continue;
                r4(Told, plan, p, base, stride);
                sum += plan.weight[p] * enthalpyDiff(r4Out[0], Told[idx]);
            }
            return sum / plan.cellWidth[c];
        };
        const [L1, L2] = gridErr.layers;
        if (!gridErr.carryOnly || gridErr.carryOnly.length !== size2D) {
            gridErr.carryOnly = new Float64Array(size2D);
            gridErr.carryRhs = new Float64Array(size2D);
        }
        const RC = gridErr.carryRhs;
        // ошибка шагов текущей фазы (в нагреве — вся ошибка по времени)
        const inPause = currentPhase === "cooling", phaseError = inPause ? E.P : E.T;
        // производная по времени нагрева переносится через паузу так же, без источников
        const rate = inPause ? gridErr.rate : null, rateRhs = rate ? new Float64Array(size2D) : null;
        let axisTau = 0;
        const useTime = timeSpec && timeSpec.kind;
        const nextOrder = nextOrderSource(timeSpec);
        const noHistoryFrom = gridErr.newColumns.length ? gridErr.newColumns[0].j : Ny;
        const h2 = timeSpec ? timeSpec.h2 : 0, h1 = timeSpec ? timeSpec.h1 : 0, h0 = timeSpec ? timeSpec.h0 : 0;
        // производные по времени в узле по слоям t(n+1), t(n), t(n−1), t(n−2) (время от t(n))
        const second = (vA, vB, vC) => timeSecondDerivative(vA, vB, vC, h2, h1);
        // Грань между соседними ячейками общая: поток через правую грань ячейки — он же поток через
        // левую грань следующей. Считается один раз: по X — запоминается для каждого столбца j,
        // по Y — переносится к следующей ячейке строки
        if (!gridErr.faceFluxX || gridErr.faceFluxX.length !== Ny) gridErr.faceFluxX = new Float64Array(Ny);
        const faceFluxX = gridErr.faceFluxX;
        for (let i = 0; i <= lastX; i++) {
            const iBase = i * strideX;
            const surface = (i === 0 || i === lastX);
            let faceFluxY = 0;
            for (let j = 0; j < Ny; j++) {
                const idx = iBase + j * strideY;
                const props = matModel.get(T[idx] - 273.15, Told[idx] - 273.15);
                const volHeatCap = props.density * props.cp, conductivity = props.k;
                const jBase = j * strideY;
                // --- сетка по толщине X ---
                let srcX, mX, offsetX = 0;
                {
                    let integral = 0, fluxR = 0;
                    for (let p = PX.cellFirst[i]; p < PX.cellFirst[i + 1]; p++) {
                        if (PX.kind[p] === 2) continue; // левая грань — правая грань предыдущей ячейки
                        r4(T, PX, p, jBase, strideX);
                        const v = r4Out[0], d = r4Out[1];
                        if (PX.kind[p] === 0) {
                            integral += PX.weight[p] * v;
                            offsetX += PX.weight[p] * enthalpyDiff(v, T[idx]);
                        } else fluxR = kAt(v) * d;
                    }
                    let fluxL = faceFluxX[j];
                    faceFluxX[j] = fluxR;
                    const h = PX.cellWidth[i];
                    mX = integral / h - T[idx];
                    offsetX /= h;
                    const discR = i < lastX ? conductivity * (T[idx + strideX] - T[idx]) / (X[i + 1] - X[i]) : 0;
                    const discL = i > 0 ? conductivity * (T[idx] - T[idx - strideX]) / (X[i] - X[i - 1]) : 0;
                    // на поверхности поток через внешнюю грань — граничное условие, одинаковое в обоих
                    if (i === 0) fluxL = 0;
                    if (i === lastX) fluxR = 0;
                    srcX = ((fluxR - fluxL) - (discR - discL)) * 1e6 / h; // К/мм → К/м и /мм → /м
                }
                // --- сетка по ширине Y ---
                let srcY = 0, mY = 0, offsetY = 0;
                if (PY && j < Ny - 2) {
                    let integral = 0, fluxR = 0, qIntegral = 0;
                    for (let p = PY.cellFirst[j]; p < PY.cellFirst[j + 1]; p++) {
                        if (PY.kind[p] === 2) continue; // левая грань — правая грань предыдущей ячейки
                        r4(T, PY, p, iBase, strideY);
                        const v = r4Out[0], d = r4Out[1];
                        if (PY.kind[p] === 0) {
                            integral += PY.weight[p] * v;
                            offsetY += PY.weight[p] * enthalpyDiff(v, T[idx]);
                            if (surface && PY.bcSub) qIntegral += PY.weight[p] * surfaceFluxAt(PY.bcSub, PY.subIndex[p], i === 0, v);
                        } else fluxR = kAt(v) * d;
                    }
                    const fluxL = j > 0 ? faceFluxY : 0;
                    faceFluxY = fluxR;
                    const h = PY.cellWidth[j];
                    mY = integral / h - T[idx];
                    offsetY /= h;
                    const discR = conductivity * (T[idx + strideY] - T[idx]) / (Y[j + 1] - Y[j]);
                    const discL = j > 0 ? conductivity * (T[idx] - T[idx - strideY]) / (Y[j] - Y[j - 1]) : 0;
                    srcY = ((fluxR - fluxL) - (discR - discL)) * 1e6 / h;
                    if (surface && PY.bcSub) srcY += invDxH[i] * (qIntegral / h - surfaceFluxAt(bc, j, i === 0, T[idx]) - surfaceCellCorrection(T, idx, j, i === 0, T[idx]));
                }
                // --- шаг по времени: локальная ошибка схемы, К ---
                // tau — первый член, tauNext — следующий
                let tau = 0, tauNext = 0;
                if (useTime && j < noHistoryFrom) {
                    // измеренная ошибка (удвоение шага) — уже ошибка решения, а не невязка: добавляется после решения
                    if (timeSpec.kind === "bdf2") {
                        const d3 = timeThirdDerivative(T[idx], Told[idx], L1[idx], L2[idx], h2, h1, h0, volHeatCap * (T[idx] - Told[idx]), volHeatCap);
                        tau = timeSpec.coef * h2 * h2 * h2 * d3;
                        tauNext = nextOrder.at(idx, j, d3);
                    } else if (timeSpec.kind === "euler") {
                        tau = -0.5 * h2 * h2 * timeSecondDerivative(T[idx], Told[idx], L1[idx], h2, h1, volHeatCap * (T[idx] - Told[idx]), volHeatCap);
                    }
                }
                // Перенос накопленной ошибки: C(n+1)·e(n+1) = (1+φ)·C(n)·e(n) − φ·C(n−1)·e(n−1) + источник (φ —
                // доля истории BDF2). Матрица разложена с теплоёмкостью luHeatCap; её отличие от C(n+1)
                // добавляется справа по прошлому слою
                const w1 = (1 + historyFactor) * heatCapacityAt(Told[idx]) + luHeatCap[idx] - heatCapacityAt(T[idx]);
                const w0 = historyFactor > 0 ? historyFactor * heatCapacityAt(L1[idx]) : 0;
                const pastX1 = mReset ? pastOffset(PX, i, jBase, strideX, idx) : Mf.X[1][idx];
                const pastY1 = !mReset ? Mf.Y[1][idx] : PY && j < Ny - 2 ? pastOffset(PY, j, iBase, strideY, idx) : 0;
                const sourceX = dtStepNow * srcX - (offsetX - pastX1 - historyFactor * (pastX1 - (mReset ? pastX1 : Mf.X[0][idx])));
                const sourceY = dtStepNow * srcY - (offsetY - pastY1 - historyFactor * (pastY1 - (mReset ? pastY1 : Mf.Y[0][idx])));
                R.X[idx] = w1 * E.X[1][idx] - w0 * E.X[0][idx] + sourceX;
                if (trackXPhase) R.Q[idx] = w1 * E.Q[1][idx] - w0 * E.Q[0][idx] + sourceX;
                R.Y[idx] = w1 * E.Y[1][idx] - w0 * E.Y[0][idx] + sourceY;
                R.T[idx] = w1 * E.T[1][idx] - w0 * E.T[0][idx] + volHeatCap * (tau + tauNext);
                R.D[idx] = w1 * E.D[1][idx] - w0 * E.D[0][idx] + volHeatCap * tauNext;
                R.M[idx] = Math.max(0, w1 * E.M[1][idx] - w0 * E.M[0][idx]);
                RC[idx] = w1 * phaseError[1][idx] - w0 * phaseError[0][idx];
                R.P[idx] = RC[idx] + volHeatCap * tau;
                if (rate) rateRhs[idx] = w1 * rate[1][idx] - w0 * rate[0][idx];
                if (j === 0 && Math.abs(tau) > axisTau) axisTau = Math.abs(tau);
                MN.X[idx] = offsetX;
                MN.Y[idx] = offsetY;
                offsetK.X[idx] = mX;
                offsetK.Y[idx] = mY;
            }
        }
        // Перекрёстный член: ячейка обменивается теплом вбок средней по толщине температурой, а схема —
        // узловой. Смещение ячейки (среднее минус узел) по толщине mX само проводится по ширине, а
        // смещение по ширине mY — по толщине. У поверхности mX первого порядка (полуячейка ~ T'·h/4), и у края
        // проёма, где температура поверхности быстро меняется по ширине, это главная часть ошибки по толщине
        if (PY) {
            const mXn = offsetK.X, mYn = offsetK.Y;
            for (let i = 0; i <= lastX; i++) {
                for (let j = 0; j < Ny; j++) {
                    const idx = i * strideX + j * strideY;
                    const dtk = dtStepNow * kAt(T[idx]);
                    const mx = mXn[idx], my = mYn[idx];
                    let lapX = 0, lapY = 0;
                    if (j > 0) lapY += invDyL[j] * (mXn[idx - strideY] - mx);
                    if (j < lastY) lapY += invDyR[j] * (mXn[idx + strideY] - mx);
                    if (i > 0) lapX += invDxL[i] * (mYn[idx - strideX] - my);
                    if (i < lastX) lapX += invDxR[i] * (mYn[idx + strideX] - my);
                    const srcCrossX = dtk * invDyH[j] * lapY;
                    R.X[idx] += srcCrossX;
                    if (trackXPhase) R.Q[idx] += srcCrossX;
                    R.Y[idx] += dtk * invDxH[i] * lapX;
                }
            }
        }
        gridErr.mReset = false;
        gridErr.d3 = nextOrder.history(noHistoryFrom);
        gridErr.stepTimeErrAxis = useTime && timeSpec.kind !== "given" ? axisTau : NaN;
        const S = gridErr.sol;
        // Скорость затухания ошибки по времени, набранной в этой фазе: тот же перенос без нового источника.
        // По ней регулятор шага оценивает, насколько ошибка шага ослабнет к моменту использования
        {
            const C = gridErr.carryOnly;
            substituteBandMatrix(matrixLU, size2D, bandWidth, RC, C, precalc);
            let before = 0, after = 0;
            for (let n = 0; n < size2D; n++) {
                before = Math.max(before, Math.abs(phaseError[1][n]));
                after = Math.max(after, Math.abs(C[n]));
            }
            if (before > 1e-9 && after > 0 && h2 > 0) gridErr.decayRate = -Math.log(after / before) / h2;
        }
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.X, S.X, precalc);
        if (PY) substituteBandMatrix(matrixLU, size2D, bandWidth, R.Y, S.Y, precalc); else S.Y.fill(0);
        // ошибка по времени переносится на каждом шаге (затухает так же, как X и Y), даже если источника
        // на этом шаге нет
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.T, S.T, precalc);
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.D, S.D, precalc);
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.M, S.M, precalc);
        for (let n = 0; n < size2D; n++) S.M[n] = Math.max(S.M[n], Math.abs(S.D[n]));
        if (inPause) substituteBandMatrix(matrixLU, size2D, bandWidth, R.P, S.P, precalc);
        if (trackXPhase) substituteBandMatrix(matrixLU, size2D, bandWidth, R.Q, S.Q, precalc);
        if (rate) {
            substituteBandMatrix(matrixLU, size2D, bandWidth, rateRhs, rate[0], precalc);
            gridErr.rate = [rate[1], rate[0]];
        }
        // X, T, D, M и затухание — всегда; Y — в 2D, P — в паузе, Q — в расчётах подбора
        const solves = 5 + (PY ? 1 : 0) + (inPause ? 1 : 0) + (trackXPhase ? 1 : 0) + (rate ? 1 : 0);
        totalCpuUnits += size2D * (ERROR_SOURCE_COST_PER_NODE + solves * 2 * bandWidth);
        if (useTime && timeSpec.kind === "given") {
            const F = timeSpec.field;
            for (let i = 0; i <= lastX; i++) for (let j = 0; j < noHistoryFrom; j++) {
                const n = i * strideX + j * strideY;
                S.T[n] += F[n];
                if (inPause) S.P[n] += F[n];
            }
            // хода ошибки до удвоения не знаем: предыдущий слой ошибки — равный текущему,
            // иначе перенос по BDF2 продолжил бы мнимый рост от нуля
            E.T[1].set(S.T);
            E.D[1].set(S.D);
            E.M[1].set(S.M);
            E.P[1].set(S.P);
        }
        if (target) {
            // поле шага цели — интерполяция между слоями: и ошибка, и смещение ячейки — тоже
            const a = target.alpha;
            for (const k of ERROR_FIELDS) {
                const cur = E[k][1], sol = S[k];
                for (let n = 0; n < size2D; n++) sol[n] = cur[n] + a * (sol[n] - cur[n]);
            }
            for (const k of ["X", "Y"]) {
                const cur = Mf[k][1], mn = MN[k];
                for (let n = 0; n < size2D; n++) mn[n] = cur[n] + a * (mn[n] - cur[n]);
            }
            if (timeSpec && h1 > 0) {
                const c = -0.5 * a * (1 - a) * h2 * h2;
                for (let n = 0; n < size2D; n++) {
                    S.T[n] += c * second(T[n], Told[n], L1[n]);
                }
            }
        }
        // сдвиг слоёв: e(n−1) ← e(n) ← e(n+1); m — так же; T(n−2) ← T(n−1) ← T(n)
        for (const k of ERROR_FIELDS) { const old = E[k][0]; E[k] = [E[k][1], S[k]]; S[k] = old; }
        for (const k of ["X", "Y"]) { const old = Mf[k][0]; Mf[k] = [Mf[k][1], MN[k]]; MN[k] = old; }
        L2.set(Told);
        gridErr.layers = [L2, L1];
        gridErr.newColumns = gridErr.newColumns.filter((c) => --c.wait > 0);
        if (target) {
            gridErr.heatingTime = heatingTimeError(Tout, target);
            rebaseErrorsToTarget(Tout, Told, target);
        }
        gridErr.now = evaluateOutputs(Tout);
    };
    // Значение поля в точке, по которой задана цель: самая холодная точка толщины на оси или узел поверхности
    const criticalValueOf = (T, target) => {
        if (target.criticalIdx >= 0) return (field) => field[target.criticalIdx];
        const { nodes, w } = lagrangeStencil(gridX.x, coldestPoint(gridX.x, Nx, (i) => T[i * strideX]).x, 4);
        return (field) => nodes.reduce((sum, i, m) => sum + w[m] * field[i * strideX], 0);
    };
    // Нагрев кончается не в заданное время, а в момент достижения цели. Ошибка в критической точке
    // сдвигает этот момент (её и показывает ошибка времени прогрева), а профиль в момент цели отличается
    // от точного только на e(x) − Ṫ(x)·e_крит/Ṫ_крит: общий уровень ошибки уходит в сдвиг момента.
    // Пауза отсчитывается от момента цели — дальше переносится ошибка именно такого профиля
    const rebaseErrorsToTarget = (Tout, Told, target) => {
        const atCritical = criticalValueOf(Tout, target);
        const F = target.fullT, h = target.fullDt;
        const rateC = (atCritical(F) - atCritical(Told)) / h;
        if (!(rateC > 0)) return;
        for (const k of ERROR_FIELDS) {
            for (const layer of gridErr.e[k]) {
                const shift = atCritical(layer) / rateC;
                for (let n = 0; n < size2D; n++) {
                    const shifted = (F[n] - Told[n]) / h * shift;
                    // остаток — по модулю: в точке и в критической точке он одного знака, и модуль разности
                    // не больше наибольшего из них
                    layer[n] = k === "M" ? Math.max(layer[n], shifted) : layer[n] - shifted;
                }
            }
        }
    };
    // Части ошибки, с которыми выдаётся результат (К, по модулю): где ошибка вычитается (corrected), —
    // остаток, иначе — она сама. Остаток сетки — один на величину (ось, средняя, критическая точка, граница
    // зоны): по наибольшей ошибке этой сетки на оси и измеренному остатку пробной пары
    const remaindersNow = () => (remainders ? remainders[currentPhase === "heating" ? 0 : remainders.length - 1] : null);
    const largestOnAxis = (field) => { let m = 0; for (let i = 0; i <= lastX; i++) m = Math.max(m, Math.abs(field[i * strideX])); return m; };
    const partT = (t, m) => (corrected ? Math.max(0, m) : Math.abs(t));
    // Ошибка на оси y = 0 и на границе зоны гибки; сдвиг границы δy = e/|dT/dy|
    const evaluateOutputs = (T) => {
        const eX = gridErr.e.X[1], eY = gridErr.e.Y[1], eT = gridErr.e.T[1], eM = gridErr.e.M[1], eQ = trackXPhase ? gridErr.e.Q[1] : eX;
        const out = emptyOutputs();
        const Y = gridY.y;
        const rest = remaindersNow(), axisX = largestOnAxis(eX), axisY = largestOnAxis(eY);
        // часть ошибки величины kind: остаток при ошибке сетки errorK, без измеренных остатков — сама ошибка
        const partX = (kind, valueK, errorK = axisX) => (rest ? remainderAt(rest.X[kind], errorK) : Math.abs(valueK));
        const partY = (kind, valueK, errorK = axisY) => (rest ? (rest.Y ? remainderAt(rest.Y[kind], errorK) : 0) : Math.abs(valueK));
        // точка, где оценка наибольшая, и части ошибки в ней (для показа: из чего складывается итог)
        const noteWorst = (b, [thicknessC, widthC, timeC], point, depthMm) => {
            if (b >= out.bound) out.worst = { thicknessC, widthC, timeC, point, depthMm };
        };
        const take = (k, depthMm) => {
            const x = partX("axis", eX[k]), y = partY("axis", eY[k]), t = partT(eT[k], eM[k]);
            out.X = Math.max(out.X, x);
            out.Y = Math.max(out.Y, y);
            out.T = Math.max(out.T, t);
            // части — в той же точке: их наибольшие значения обычно в разных местах
            const b = combinedError(x, y, t);
            noteWorst(b, [x, y, t], "axis", depthMm);
            out.bound = Math.max(out.bound, b);
        };
        // распределения частей по выходным точкам — для деления общей цели (расчёты подбора)
        if (simulation.exportErrorFields) {
            // XP — ошибка по толщине, набранная в текущей фазе, XC — пришедшая из прошлой; C — исправленный результат
            out.axis = { x: Array.from(gridX.x), X: [], Y: [], M: [], XP: [], XC: [], C: [] };
            for (let i = 0; i <= lastX; i++) {
                const k = i * strideX;
                out.axis.X.push(Math.abs(eX[k])); out.axis.Y.push(Math.abs(eY[k])); out.axis.M.push(Math.max(0, eM[k]));
                out.axis.XP.push(Math.abs(eQ[k])); out.axis.XC.push(Math.abs(eX[k] - eQ[k]));
                out.axis.C.push(T[k] + eX[k] + eY[k] + eT[k]);
            }
            out.zone = null;
        }
        // ось y = 0 — по всей толщине
        for (let i = 0; i <= lastX; i++) {
            take(i * strideX, gridX.x[i]);
            out.YAxis = Math.max(out.YAxis, partY("axis", eY[i * strideX]));
            if (i === 0 || i === lastX) out.XSurf = Math.max(out.XSurf, partX("axis", eX[i * strideX]));
        }
        // ошибка средней по толщине температуры на оси: среднее от частей в узлах
        const meanOf = (partAt) => {
            let sum = 0;
            for (let i = 0; i < lastX; i++) sum += 0.5 * (partAt(i * strideX) + partAt((i + 1) * strideX)) * (gridX.x[i + 1] - gridX.x[i]);
            return sum / (gridX.x[lastX] - gridX.x[0]);
        };
        out.axisMean = { thicknessC: meanOf((k) => partX("mean", eX[k])), widthC: meanOf((k) => partY("mean", eY[k])), timeC: meanOf((k) => partT(eT[k], eM[k])) };
        // граница зоны гибки — там, где самый холодный слой сечения опускается до T min формования
        // (как зона считается в интерфейсе: вся толщина не холоднее T min); ошибка — у этого слоя
        if (!cfg.is1D && Ny >= 4) {
            const cold = Array.from({ length: Ny }, (_, j) => coldestPoint(gridX.x, Nx, (i) => T[i * strideX + j * strideY]));
            const coldK = Float64Array.from(cold, (c) => c.value);
            const correctedColdK = (j) => coldestPoint(gridX.x, Nx, (i) => { const k = i * strideX + j * strideY; return T[k] + eX[k] + eY[k] + eT[k]; }).value;
            // значение поля в самой холодной точке сечения j
            const atCold = (j) => {
                const { nodes, w } = lagrangeStencil(gridX.x, cold[j].x, 4);
                return (field) => { let v = 0; for (let m = 0; m < 4; m++) v += w[m] * field[nodes[m] * strideX + j * strideY]; return v; };
            };
            // Граница — по кубической интерполяции Лагранжа самого холодного слоя через 4 сечения вокруг
            // неё (с зеркалом через ось y = 0): той же точности, что и реконструкция в источниках ошибки.
            // Линейная интерполяция между сечениями сама даёт ошибку положения границы того же порядка,
            // что и сетка, и её в оценке нет. Так же границу ищет интерфейс (findFullThicknessHalfWidth)
            for (let j = 0; j + 1 < Ny; j++) {
                if (!(coldK[j] >= formingBoundaryK && coldK[j + 1] < formingBoundaryK)) continue;
                const stencil = cubicStencilY(Y, j);
                const valueAt = (yy) => { let v = 0; const w = lagrangeWeights(stencil.ys, yy); for (let m = 0; m < 4; m++) v += w[m] * coldK[stencil.cols[m]]; return v; };
                let lo = Y[j], hi = Y[j + 1];
                for (let it = 0; it < 50; it++) { const mid = 0.5 * (lo + hi); if (valueAt(mid) >= formingBoundaryK) lo = mid; else hi = mid; }
                const yMm = 0.5 * (lo + hi);
                const w = lagrangeWeights(stencil.ys, yMm), dw = lagrangeDerivWeights(stencil.ys, yMm);
                const heatingRate = gridErr.rate?.[1];
                let x = 0, y = 0, t = 0, restT = 0, q = 0, slope = 0, dTdt = 0;
                for (let m = 0; m < 4; m++) {
                    const c = stencil.cols[m], at = atCold(c);
                    if (heatingRate) dTdt += w[m] * at(heatingRate);
                    x += w[m] * at(eX); y += w[m] * at(eY); t += w[m] * at(eT); restT += w[m] * at(eM); q += w[m] * at(eQ);
                    slope += dw[m] * coldK[c];
                }
                const dTdyAbs = Math.abs(slope);
                // У границы ошибка по ширине меняет знак, и точно на ней бывает случайно близка к нулю, а
                // неточность оценки — нет: остаток — по наибольшей ошибке от оси до границы (по самому холодному слою)
                let yScale = Math.abs(y);
                for (let c = 0; c <= j; c++) yScale = Math.max(yScale, Math.abs(atCold(c)(eY)));
                const px = partX("axis", x, Math.max(axisX, Math.abs(x))), py = partY("zone", y, Math.max(axisY, yScale)), pt = partT(t, restT);
                out.X = Math.max(out.X, px);
                out.Y = Math.max(out.Y, py);
                out.T = Math.max(out.T, pt);
                const bound = combinedError(px, py, pt);
                noteWorst(bound, [px, py, pt], "zone", null);
                out.bound = Math.max(out.bound, bound);
                out.XSurf = Math.max(out.XSurf, px);
                out.YZone = Math.max(out.YZone, py);
                out.zonePosMm = yMm;
                out.zoneShiftMm = slope !== 0 ? -(x + y + t) / slope : 0; // поправка положения границы
                // скорость, с которой граница уходит от оси, если греть дольше (мм/с)
                if (heatingRate && slope !== 0) out.zoneRateMmps = -dTdt / slope;
                if (simulation.exportErrorFields) {
                    // cold — исправленная температура самого холодного слоя в сечениях от оси до границы: [y, К]
                    out.zone = { X: Math.abs(x), Y: yScale, M: Math.max(0, restT), XP: Math.abs(q), XC: Math.abs(x - q), positionMm: yMm + out.zoneShiftMm, slopeKPerMm: dTdyAbs, cold: Array.from({ length: j + 1 }, (_, c) => [Y[c], correctedColdK(c)]) };
                }
                if (dTdyAbs > 0 && bound / dTdyAbs >= out.zoneMm) {
                    out.zoneMm = bound / dTdyAbs;
                    out.zoneParts = { thicknessMm: px / dTdyAbs, widthMm: py / dTdyAbs, timeMm: pt / dTdyAbs };
                }
                break;
            }
        }
        return out;
    };
    // Ошибка момента достижения цели: e в критической точке / скорость её нагрева
    const heatingTimeError = (field, target) => {
        const at = criticalValueOf(field, target);
        const eX = at(gridErr.e.X[1]), eY = at(gridErr.e.Y[1]), eT = at(gridErr.e.T[1]), M = Math.max(0, at(gridErr.e.M[1]));
        const rest = remaindersNow(), axisX = largestOnAxis(gridErr.e.X[1]), axisY = largestOnAxis(gridErr.e.Y[1]);
        if (!(target.rateKps > 0)) return null;
        // части — для плана сеток (допуск по времени нагрева): до переноса ошибки в сдвиг момента цели
        // signedS — сдвиг момента цели со знаком: точный момент = расчётный + signedS
        const X = rest ? remainderAt(rest.X.critical, axisX) : Math.abs(eX);
        const Y = rest ? (rest.Y ? remainderAt(rest.Y.critical, axisY) : 0) : Math.abs(eY), T = partT(eT, M);
        return { signedS: -(eX + eY + eT) / target.rateKps, seconds: combinedError(X, Y, T) / target.rateKps, X, Y, T, M, axisX, axisY, rateKps: target.rateKps };
    };

// --- 7.5. Основной временной цикл ---
    let heatingRateKps = null;
    // Максимум температуры поверхностей за весь нагрев (по всей ширине, по принятым шагам): при колебаниях
    // ТЭНов поверхность может пройти через запретную зону и к концу нагрева вернуться ниже — по профилю
    // в конце нагрева это не видно. side — поверхность, у которой максимум.
    // Верх и низ — отдельно: каждый гладко зависит от фазы регулятора, а общий — большее из двух — имеет
    // излом, где лидерство переходит к другой поверхности. Только узлы поверхностей: максимум «по половине
    // толщины» брал бы середину листа, когда та горячее поверхности, и зависел бы от сетки
    const heatingPeak = { K: -Infinity, timeS: 0, side: "top", topK: -Infinity, bottomK: -Infinity };
    const surfaceMaxima = []; // [момент, верх, низ] по шагам нагрева
    const trackHeatingPeak = (buf, tEnd) => {
        let topK = -Infinity, bottomK = -Infinity;
        for (let j = 0; j < Ny; j++) {
            const kt = j * strideY, kb = lastX * strideX + j * strideY;
            const vt = buf[kt] + correctionAt(kt), vb = buf[kb] + correctionAt(kb);
            if (vt > topK) topK = vt;
            if (vb > bottomK) bottomK = vb;
        }
        if (meanTargetC != null) surfaceMaxima.push([tEnd, topK, bottomK]);
        notePeak(topK, bottomK, tEnd);
    };
    const notePeak = (topK, bottomK, tEnd) => {
        if (topK > heatingPeak.topK) heatingPeak.topK = topK;
        if (bottomK > heatingPeak.bottomK) heatingPeak.bottomK = bottomK;
        const maxK = topK >= bottomK ? topK : bottomK;
        if (maxK > heatingPeak.K) {
            heatingPeak.K = maxK;
            heatingPeak.timeS = tEnd;
            heatingPeak.side = topK >= bottomK ? "top" : "bottom";
        }
    };
    mainSimulationLoop: while (true) {
        if (totalCpuUnits > MAX_TOTAL_CPU_UNITS) {
            status = { type: "abort", code: "tooExpensive", message: "Simulation terminated: Total CPU complexity exceeded safety limit." };
            break;
        }
        if (countTimeSteps > MAX_TOTAL_TIME_STEPS) {
            status = { type: "abort", code: "tooExpensive", message: "Simulation terminated: Exceeded maximum time steps limit." };
            break;
        }
        if (startStepPending) {
            startStepPending = false;
            dt = predictStartStep(buffers[step % 3]);
        }
        // Ограничение шага по границам фаз
        if (currentPhase === "heating") {
            dt = fitStepToIntervalEnd(dt, (targetType === "time" ? targetValue : simulationMaxTime) - time);
        } else {
            dt = fitStepToIntervalEnd(dt, totalCoolingTime - coolingTimeElapsed);
        }
        if (dt < MIN_TIME_STEP_S) {
            // Цель-время достигнута, когда нагрев дошёл до заданного времени (шаг подогнан к нему)
            if (currentPhase === "heating" && targetType === "time" && time >= targetValue - 1e-4) reachedTarget = true;
            // Пауза — всегда после достижения цели нагрева, если она задана
            if (currentPhase === "heating" && totalCoolingTime > 0 && reachedTarget && step > 1) {
                switchToCoolingPhase();
                continue;
            }
            const isCoolingFinished = currentPhase === "cooling" && (totalCoolingTime - coolingTimeElapsed) <= 1e-4;
            const hitMaxTime = currentPhase === "heating" && step > 1 && time >= simulationMaxTime - 1e-4;
            if (hitMaxTime && !reachedTarget && targetType !== "time") {
                // Не «зависание» шага, а исчерпан лимит времени: цель за maxTimeSeconds не достигнута
                const T = buffers[step % 3];
                let criticalK = Infinity;
                if (targetType === "surfaceTemperature") criticalK = Math.max(T[idxTop], T[idxBot]);
                else for (let i = 0; i < Nx; i++) if (T[i * strideX] < criticalK) criticalK = T[i * strideX];
                const what = targetType === "surfaceTemperature" ? "max surface temperature" : "min temperature through thickness";
                status = {
                    type: "error",
                    code: "notReached",
                    params: { limitS: simulationMaxTime, what: targetType === "surfaceTemperature" ? "surface" : "min", value: Number((criticalK - 273.15).toFixed(1)), target: targetValue },
                    message: `Target not reached within maxTimeSeconds = ${simulationMaxTime} s: ${what} is ${(criticalK - 273.15).toFixed(1)}°C, target ${targetValue}°C. Increase maxTimeSeconds or heating power.`
                };
            } else if (!isCoolingFinished && (step <= 1 || (!reachedTarget && targetType !== "time"))) {
                status = {
                    type: "error",
                    code: "unstable",
                    message: `Simulation stalled completely: Time step fell below the time resolution on step #${step} (${currentPhase}).`
                };
            }
            break;
        }
        const curIdx = step % 3;
        const newIdx = (step + 1) % 3;
        buffers[newIdx].set(buffers[curIdx]);

        if (currentPhase === "heating") {
            updateBoundaryContextForTime(bc, time + probeTimeOffset + dt);
        }

// --- Коэффициенты схемы по времени для этой попытки шага ---
        // BDF2 в энтальпийной форме: a0·E(n+1) + a1·E(n) + a2·E(n−1) = dt·L(T(n+1)).
        // Делим на a0: [E(n+1) − E(n)] = (dt/a0)·L(T(n+1)) + (a2/a0)·[E(n) − E(n−1)],
        // т.е. та же матрица, что у Эйлера, с шагом dtStep = dt/a0 и добавкой истории в правую часть
        const stepRatio = prevAcceptedDt > 0 ? dt / prevAcceptedDt : 0;
        const stepIsBdf2 = useBdf2Scheme && smoothHistorySteps >= 1 && isBdf2StepRatio(stepRatio);
        let dtStep = dt;
        let bdfA0 = 1.0, bdfA1 = -1.0, bdfA2 = 0.0;
        if (stepIsBdf2) {
            const w = stepRatio;
            bdfA0 = (1 + 2 * w) / (1 + w);
            bdfA1 = -(1 + w);
            bdfA2 = (w * w) / (1 + w);
            dtStep = dt / bdfA0;
            const histFactor = bdfA2 / bdfA0;
            const Tn = buffers[curIdx];
            const Tnm1 = buffers[(step + 2) % 3];
            for (let k = 0; k < size2D; k++) {
                // E(n) − E(n−1) точно через секущую теплоёмкость (учитывает скачок cp в зоне стеклования)
                const props = matModel.get(Tn[k] - 273.15, Tnm1[k] - 273.15);
                bdfHistoryTerm[k] = histFactor * props.density * props.cp * (Tn[k] - Tnm1[k]);
            }
        }
// --- Итерации Пикара (нелинейная сходимость на текущем шаге dt) ---
        let nonlinearConverged = false;
        const replay = probeReplay.length && probeReplay[0].sol.length === size2D ? probeReplay.shift() : null;
        if (!replay) probeReplay.length = 0;
        let lastIterMaxSignedDiff = 0.0;
        // Оценка оставшейся ошибки итераций: при линейной сходимости с коэффициентом ρ
        // после последней поправки δ остаётся ≈ δ·ρ/(1−ρ); при одной итерации — сама δ
        let picardRemainingErrK = 0.0;
        if (replay) {
            buffers[newIdx].set(replay.sol);
            matrixLU.set(replay.LU);
            luHeatCap.set(replay.heatCap);
            residualOut.value = replay.res;
            picardRemainingErrK = replay.pic;
            nonlinearConverged = true;
        }
        let prevDeltaK = Infinity;
        let luValidForStep = false;
        for (let iter = 0; iter < (replay ? 0 : MAX_PICARD_ITERATIONS); iter++) {
            totalPicardIterations++;
            matrixA.fill(0);
            origDiag.c.fill(0);
            origDiag.w.fill(0);
            origDiag.e.fill(0);
            origDiag.n.fill(0);
            origDiag.s.fill(0);
            const useChord = iter > 0 && luValidForStep;
// Сборка ленточной матрицы A и правой части rhsVec
            for (let i = 0; i <= lastX; i++) {
                const iBase = i * strideX;
                const idxInvDxH = invDxH[i];
                for (let j = 0; j <= lastY; j++) {
                    const idxRow = iBase + j * strideY;
                    const currentTempK = buffers[newIdx][idxRow];
                    const oldTempC = buffers[curIdx][idxRow] - 273.15;
                    const props = matModel.get(currentTempK - 273.15, oldTempC);
                    const volHeatCap = props.density * props.cp;
                    if (!useChord) luHeatCap[idxRow] = volHeatCap;
                    const dtkEff = dtStep * props.k;
                    rhsVec[idxRow] = buffers[curIdx][idxRow] * volHeatCap + (stepIsBdf2 ? bdfHistoryTerm[idxRow] : 0.0);
                    let centerCoeff = volHeatCap;
                    const matRowOffset = idxRow * abRowStride + lead;
// Диффузия и граничные условия по толщине X
                    if (i > 0 && i < lastX) {
                        const coeffLeft = dtkEff * idxInvDxH * invDxL[i];
                        const coeffRight = dtkEff * idxInvDxH * invDxR[i];
                        matrixA[matRowOffset - strideX] = -coeffLeft;
                        matrixA[matRowOffset + strideX] = -coeffRight;
                        centerCoeff += (coeffLeft + coeffRight);
                    } else {
                        const isTopBound = (i === 0);
                        const coeffNext = isTopBound ? (dtkEff * idxInvDxH * invDxR[i]) : (dtkEff * idxInvDxH * invDxL[i]);
                        matrixA[matRowOffset + (isTopBound ? strideX : -strideX)] = -coeffNext;
                        centerCoeff += coeffNext;
                        const currentTempK_2 = currentTempK * currentTempK;
                        const currentTempK_3 = currentTempK_2 * currentTempK;
                        const currentTempK_4 = currentTempK_2 * currentTempK_2;
                        let q_conv, dq_conv, q_rad, dq_rad;
                        if (currentPhase === "heating") {
                            const fH = isTopBound ? bc.viewFactorsTop[j] : bc.viewFactorsBot[j];
                            if (isTopBound) {
                                q_conv = bc.precalcConvTopH[j] * (bc.precalcConvTopAir[j] - currentTempK);
                                dq_conv = -bc.precalcConvTopH[j];
                                const lossTop = bc.radLossTop[j];
                                q_rad = bc.radFactorTopBase * fH * (bc.T_top_K_4 - currentTempK_4) + lossTop * (bc.envTopK4[j] - currentTempK_4);
                                dq_rad = -4 * (bc.radFactorTopBase * fH + lossTop) * currentTempK_3;
                            } else {
                                q_conv = bc.precalcConvBotH[j] * (bc.precalcConvBotAir[j] - currentTempK);
                                dq_conv = -bc.precalcConvBotH[j];
                                const lossBot = bc.radLossBot[j];
                                q_rad = bc.radFactorBotBase * fH * (bc.T_bot_K_4 - currentTempK_4) + lossBot * (bc.envBotK4[j] - currentTempK_4);
                                dq_rad = -4 * (bc.radFactorBotBase * fH + lossBot) * currentTempK_3;
                            }
                        } else {
                            q_conv = hCooling * (bc.ambientTemperatureK - currentTempK);
                            dq_conv = -hCooling;
                            q_rad = bc.radFactorAmbient * (bc.surroundingsK_4 - currentTempK_4);
                            dq_rad = -4 * bc.radFactorAmbient * currentTempK_3;
                        }
                        centerCoeff -= (dtStep * idxInvDxH) * (dq_conv + dq_rad);
                        rhsVec[idxRow] += (dtStep * idxInvDxH) * ((q_conv + q_rad) - (dq_conv + dq_rad) * currentTempK
                            + surfaceCellCorrection(buffers[newIdx], idxRow, j, isTopBound, currentTempK));
                    }
// Диффузия и граничные условия по полуширине Y
                    if (!cfg.is1D) {
                        const idxInvDyH = invDyH[j];
                        if (j > 0 && j < lastY) {
                            const coeffLeftY = dtkEff * idxInvDyH * invDyL[j];
                            const coeffRightY = dtkEff * idxInvDyH * invDyR[j];
                            matrixA[matRowOffset - strideY] = -coeffLeftY;
                            matrixA[matRowOffset + strideY] = -coeffRightY;
                            centerCoeff += (coeffLeftY + coeffRightY);
                        } else if (j === 0) {
                            // Ось симметрии: половинная ячейка (dyHat[0] = dy[0]/2) уже учтена в invDyH,
                            // поток к соседу считается один раз — иначе энергия не сохраняется
                            const coeffRightY = dtkEff * idxInvDyH * invDyR[j];
                            matrixA[matRowOffset + strideY] = -coeffRightY;
                            centerCoeff += coeffRightY;
                        } else if (j === lastY) {
                            // Открытый край области: лист продолжается за y = max.
                            // За краем — виртуальный узел на том же шаге dy (поэтому и справа invDyL),
                            // поток к нему считается по прошлому шагу и уходит из области.
                            const coeffLeftY = dtkEff * idxInvDyH * invDyL[j];
                            const coeffRightY = dtkEff * idxInvDyH * invDyL[j];
                            matrixA[matRowOffset - strideY] = -coeffLeftY;
                            centerCoeff += coeffLeftY;
                            const T_edge_old = buffers[curIdx][idxRow];
                            // Вдали от нагрева избыток над цехом (любого знака) затухает экспоненциально,
                            // иначе — продолжение прямой; виртуальный узел не переходит через T цеха
                            const T_prev_old = buffers[curIdx][idxRow - strideY];
                            const ambK = bc.ambientTemperatureK;
                            const eN = T_edge_old - ambK;
                            const eP = T_prev_old - ambK;
                            const T_virtual = (eN * eP > 0 && Math.abs(eP) > Math.abs(eN))
                                ? ambK + eN * (eN / eP)
                                : T_edge_old - (T_prev_old - T_edge_old);
                            const T_target = (T_virtual - ambK) * eN < 0 ? ambK : T_virtual;
                            rhsVec[idxRow] += coeffRightY * (T_target - T_edge_old);
                        }
                    }
                    matrixA[matRowOffset] = centerCoeff;
                    origDiag.c[idxRow] = centerCoeff;
                    if (!cfg.is1D) {
                        if (j > 0) origDiag.w[idxRow] = matrixA[matRowOffset - strideY];
                        if (j < lastY) origDiag.e[idxRow] = matrixA[matRowOffset + strideY];
                    }
                    if (i > 0) origDiag.n[idxRow] = matrixA[matRowOffset - strideX];
                    if (i < lastX) origDiag.s[idxRow] = matrixA[matRowOffset + strideX];
                }
            }
// Решение СЛАУ
            let solverSuccess;
            if (useChord) {
                // Коррекция по невязке: LU(A_k0)·δ = b − A·T, T += δ. Неподвижная точка та же, что у Пикара
                const Tcur = buffers[newIdx];
                for (let idx = 0; idx < size2D; idx++) {
                    let ax = origDiag.c[idx] * Tcur[idx];
                    const w = origDiag.w[idx], e = origDiag.e[idx], n = origDiag.n[idx], so = origDiag.s[idx];
                    if (w !== 0) ax += w * Tcur[idx - strideY];
                    if (e !== 0) ax += e * Tcur[idx + strideY];
                    if (n !== 0) ax += n * Tcur[idx - strideX];
                    if (so !== 0) ax += so * Tcur[idx + strideX];
                    chordResidual[idx] = rhsVec[idx] - ax;
                }
                solverSuccess = substituteBandMatrix(matrixLU, size2D, bandWidth, chordResidual, solverX, precalc);
                if (solverSuccess) for (let idx = 0; idx < size2D; idx++) solverX[idx] += Tcur[idx];
                residualOut.value = 0.0;
                totalCpuUnits += CHORD_PASS_CPU_COST;
                currentStepCpuUnits += CHORD_PASS_CPU_COST;
            } else {
                matrixLU.set(matrixA);
                solverSuccess = factorBandMatrix(matrixLU, size2D, bandWidth, precalc) &&
                    substituteBandMatrix(matrixLU, size2D, bandWidth, rhsVec, solverX, precalc);
                if (solverSuccess) computeBandResidual(size2D, strideX, strideY, rhsVec, solverX, origDiag, residualOut);
                luValidForStep = solverSuccess;
                totalCpuUnits += PICARD_PASS_CPU_COST;
                currentStepCpuUnits += PICARD_PASS_CPU_COST;
            }
            if (currentStepCpuUnits > MAX_ALLOWED_STEP_CPU_UNITS) {
                status = {
                    type: "abort",
                    code: "tooExpensive",
                    message: `Simulation killed on the fly: Matrix loop lockdown. CPU workload limit exceeded (${currentStepCpuUnits} units) on a single time coordinate.`
                };
                break mainSimulationLoop;
            }
// Проверка на вырожденность и потерю точности линейного решателя
            if (!solverSuccess || !Number.isFinite(residualOut.value) || residualOut.value > 1e-7) {
                countRejectedSteps++;
                countConsecutiveRejectedSteps++;
                if (countConsecutiveRejectedSteps > MAX_CONSECUTIVE_REJECTIONS) {
                    status = {
                        type: "error",
                        code: "unstable",
                        message: !solverSuccess
                            ? `Simulation aborted on the fly: Matrix singularity and consecutive step rejections (${countConsecutiveRejectedSteps} times).`
                            : `Simulation aborted: Linear solver lost precision (residual: ${Number.isFinite(residualOut.value) ? residualOut.value.toExponential(2) : "NaN"}).`
                    };
                    break mainSimulationLoop;
                }
                dt *= DT_FAILURE_SHRINK;
                if (dt < MIN_TIME_STEP_S) {
                    status = {
                        type: "error",
                        code: "unstable",
                        message: !solverSuccess
                            ? `Time step reached critical minimum limit due to matrix singularity (${currentPhase}).`
                            : `Time step fell below critical limit due to ill-conditioned matrix (${currentPhase}).`
                    };
                    break mainSimulationLoop;
                }
                continue mainSimulationLoop;
            }
// Оценка невязки итерации Пикара
            let maxDeltaK = 0;
            let localMaxSignedDiff = 0;
            for (let k = 0; k < size2D; k++) {
                const newTemp = solverX[k];
                if (!Number.isFinite(newTemp)) {
                    status = {
                        type: "error",
                        code: "unstable",
                        message: `Numerical instability: Non-finite temperature detected at node ${k}, step ${step}, iteration ${iter}.`
                    };
                    break mainSimulationLoop;
                }
                const diffSigned = newTemp - buffers[newIdx][k];
                const diffAbs = Math.abs(diffSigned);
                if (!Number.isFinite(diffAbs)) {
                    status = {
                        type: "error",
                        code: "unstable",
                        message: `Numerical instability: Invalid temperature difference at node ${k}, step ${step}, iteration ${iter}.`
                    };
                    break mainSimulationLoop;
                }
                if (diffAbs > maxDeltaK) {
                    maxDeltaK = diffAbs;
                    localMaxSignedDiff = diffSigned;
                }
            }

            buffers[newIdx].set(solverX);
            lastIterMaxSignedDiff = localMaxSignedDiff;
            // Скорость сходимости ρ — отношение поправок соседних итераций. При линейной сходимости
            // оставшаяся ошибка — сумма будущих поправок: δ·ρ/(1−ρ). На первой итерации ρ ещё
            // неизвестна — остаток оценивается самой поправкой
            const rho = Number.isFinite(prevDeltaK) && prevDeltaK > 0 ? maxDeltaK / prevDeltaK : NaN;
            picardRemainingErrK = !Number.isFinite(rho) ? maxDeltaK : rho < 1 ? maxDeltaK * rho / (1 - rho) : Infinity;
            // остаток итераций мал на фоне ошибки шага по времени
            const iterationTolK = iterationToleranceK();
            if (picardRemainingErrK < iterationTolK) {
                nonlinearConverged = true;
                break;
            }
            if (useChord) {
                // Хорда (старое разложение) сходится медленно или не сходится: обновить разложение,
                // если оставшиеся итерации хорды обошлись бы дороже одного разложения
                const chordItersLeft = rho < 1 ? Math.log(iterationTolK / picardRemainingErrK) / Math.log(rho) : Infinity;
                if (chordItersLeft * CHORD_PASS_CPU_COST > PICARD_PASS_CPU_COST) luValidForStep = false;
            } else if (rho >= 1) {
                // Не сжимает даже итерация со свежей матрицей — шаг не сойдётся: отказ, шаг уменьшается
                break;
            }
            prevDeltaK = maxDeltaK;
        }
// --- Обработка отказа нелинейной сходимости (откат шага dt) ---
        if (!nonlinearConverged) {
            countRejectedSteps++;
            countConsecutiveRejectedSteps++;
            if (currentStepCpuUnits > MAX_ALLOWED_STEP_CPU_UNITS) {
                status = {
                    type: "abort",
                    code: "tooExpensive",
                    message: `Simulation killed: Matrix loop lockdown. Step CPU complexity (${currentStepCpuUnits}) exceeded limit on step #${step}.`
                };
                break;
            }
            if (countConsecutiveRejectedSteps > MAX_CONSECUTIVE_REJECTIONS) {
                status = {
                    type: "abort",
                    code: "unstable",
                    message: `Simulation aborted on the fly: High numerical friction and consecutive step rejections (${countConsecutiveRejectedSteps} times).`
                };
                break;
            }
            dt *= DT_FAILURE_SHRINK;
            if (dt < MIN_TIME_STEP_S) {
                status = { type: "error", code: "unstable", message: `Time step reached critical minimum limit (${currentPhase}).` };
                break;
            }
            continue;
        }
        countConsecutiveRejectedSteps = 0;
        if (!startProbeDoneInPhase && stepCountInPhase === 0 && (!startProbe || typeof startProbe.stage === "string")) {
            const sp = startProbe;
            if (!sp || sp.stage === "retry") {
                startProbe = { stage: "check1", h: dt, full: Float64Array.from(buffers[newIdx]), start: Float64Array.from(buffers[curIdx]) };
                dt *= 0.5;
                continue;
            }
            if (sp.stage === "check1") {
                sp.half1 = probeSnapshot(buffers[newIdx], matrixLU, luHeatCap, residualOut.value, picardRemainingErrK);
                buffers[curIdx].set(buffers[newIdx]);
                probeTimeOffset = 0.5 * sp.h;
                sp.stage = "check2";
                continue;
            }
            // check2: оба полушага посчитаны
            let err = 0;
            // по оси листа — как ошибка шагов и проба на столбце
            for (let i = 0; i <= lastX; i++) {
                const d = Math.abs(buffers[newIdx][i * strideX] - sp.full[i * strideX]);
                if (d > err) err = d;
            }
            const half2 = probeSnapshot(buffers[newIdx], matrixLU, luHeatCap, residualOut.value, picardRemainingErrK);
            buffers[curIdx].set(sp.start);
            probeTimeOffset = 0;
            const tol = phaseTimeToleranceK();
            // Проба с ошибкой больше допуска — старт пересчитывается с меньшим шагом. Меньшую ошибку
            // принимаем как есть: увеличить первый шаг стоило бы ещё трёх решений, а после пробы
            // регулятор и так растит шаг (до BDF2_MAX_STEP_RATIO за шаг)
            // превышение в пределах порога итераций — проба принимается
            if (err - tol > iterationToleranceK()) {
                // повтор с шагом, гарантированно укладывающимся в допуск (нижняя граница показателя)
                dt = sp.h * Math.pow(tol / err, 1 / PROBE_ERROR_ORDER_MIN);
                startProbe = { stage: "retry" };
                countRejectedSteps++;
                continue;
            }
            startProbe = { stage: 1, h: sp.h, full: sp.full };
            probeReplay.push(sp.half1, half2);
            dt = 0.5 * sp.h;
            continue;
        }
// --- Проверка перегрева (температуры деструкции) ---
        let overHeated = false;
        let maxObservedT = 0;
        for (let i = 0; i < size2D; i++) {
            if (buffers[newIdx][i] > maxObservedT) maxObservedT = buffers[newIdx][i];
            if (buffers[newIdx][i] >= decompTempK) overHeated = true;
        }
        // Температура деструкции — не физическое событие: уравнения на ней не меняются, это только
        // предупреждение. Выходить на неё точно (откатом шага) нужно, только если на ней кончается нагрев
        if (overHeated && currentPhase === "heating") {
            let maxOldT = 0;
            if (stopAtMaxTemperature) {
                for (let i = 0; i < size2D; i++) {
                    if (buffers[curIdx][i] > maxOldT) maxOldT = buffers[curIdx][i];
                }
            }
            const deltaTOverheat = maxObservedT - maxOldT;
            // Перескок предела больше порога итераций — шаг пересчитывается короче (линейно до предела), пока
            // перескок не станет мал. Каждый пересчёт короче предыдущего: maxOld < предел < maxObserved
            if (stopAtMaxTemperature && maxObservedT - decompTempK > iterationToleranceK() && maxOldT < decompTempK) {
                const nextDt = dt * (decompTempK - maxOldT) / deltaTOverheat;
                if (nextDt >= MIN_TIME_STEP_S) {
                    countRejectedSteps++;
                    dt = nextDt;
                    continue;
                }
            }
            status = { type: "warn", code: "decomposition", params: { limit: material.decompositionTemp }, message: `Degradation! Temperature > ${material.decompositionTemp}°C.` };
            if (stopAtMaxTemperature) {
                trackHeatingPeak(buffers[newIdx], time + dt);
                time += dt;
                countTimeSteps++;
                if (totalCoolingTime > 0) {
                    step++;
                    currentStepCpuUnits = 0;
                    switchToCoolingPhase();
                    continue;
                }
                // Принятый шаг: итоговый профиль должен браться из него, а не из предыдущего
                step++;
                logHistoryGlobal(time + coolingTimeElapsed, true);
                break;
            }
        }
// --- Проверка достижения целевой температуры (с точной подгонкой dt) ---
        let forceStop = false;
        let targetStepInfo = null;
        if (currentPhase === "heating" && targetK != null && targetType !== "time") {
            let criticalNodeIdx = 0;
            let isReached = false;
            let criticalOldK = NaN, criticalNewK = NaN;
            if (targetType === "minTemperature") {
                const minValK = minAcrossThicknessK(buffers[newIdx], gridX.x, Nx, strideX);
                criticalOldK = minAcrossThicknessK(buffers[curIdx], gridX.x, Nx, strideX);
                criticalNewK = minValK;
                isReached = minValK >= targetK;
            } else if (targetType === "surfaceTemperature") {
                const topK = buffers[newIdx][idxTop];
                const botK = buffers[newIdx][idxBot];
                const maxSurfaceK = topK > botK ? topK : botK;
                criticalNodeIdx = topK >= botK ? idxTop : idxBot;
                criticalOldK = buffers[curIdx][criticalNodeIdx];
                criticalNewK = maxSurfaceK;
                isReached = maxSurfaceK >= targetK;
            }
            if (isReached) {
                const oldNodeT = criticalOldK;
                const deltaTTarget = criticalNewK - oldNodeT;
                if (deltaTTarget > 1e-9 && oldNodeT < targetK && !targetStepRedone) {
                    // шаг пересчитывается точно до момента цели: интерполяция между слоями добавляет
                    // свою ошибку, которую шаг по времени не контролирует
                    const alpha = clamp((targetK - oldNodeT) / deltaTTarget, 0.0, 1.0);
                    // промах по цели больше порога итераций — пересчёт
                    if (criticalNewK - targetK > iterationToleranceK()) {
                        targetStepRedone = true;
                        countRejectedSteps++;
                        dt *= alpha;
                        continue;
                    }
                }
                if (deltaTTarget > 1e-9 && oldNodeT < targetK) {
                    const alpha = clamp((targetK - oldNodeT) / deltaTTarget, 0.0, 1.0);
                    const prevBuf = buffers[curIdx];
                    const currBuf = buffers[newIdx];
                    heatingRateKps = deltaTTarget / dt;
                    targetStepInfo = {
                        alpha, fullDt: dt, fullT: Float64Array.from(currBuf),
                        rateKps: deltaTTarget / dt,
                        criticalIdx: targetType === "minTemperature" ? -1 : criticalNodeIdx
                    };
                    dt *= alpha;
                    for (let k = 0; k < size2D; k++) {
                        currBuf[k] = prevBuf[k] + alpha * (currBuf[k] - prevBuf[k]);
                    }
                }
                forceStop = true;
            }
        }
// --- Оценка локальных погрешностей (пространственной и временной) ---
        // Локальная ошибка шага по времени для выбора следующего шага — наибольшая по оси листа (y = 0),
        // по всей толщине: там же, где оценивается результат. Берётся из переноса ошибки (те же формулы
        // источника). По трём узлам (поверхности и середина) терялся фронт стеклования внутри толщины:
        // там скачок теплоёмкости, и ошибка шага в 2–6 раз больше, чем на поверхностях
        let currentStepTimeErr = 0.0;

        if (nonlinearConverged) {
            if (picardRemainingErrK > maxPicardConvergenceErrorC) maxPicardConvergenceErrorC = picardRemainingErrK;
            if (residualOut.value > maxLinearResidual) maxLinearResidual = residualOut.value;
            const convergedT = buffers[newIdx];
            const prevT = buffers[curIdx];
            {
                const h2 = targetStepInfo ? targetStepInfo.fullDt : dt;
                const h1 = t_n - t_nm1, h0 = t_nm1 - t_nm2;
                let timeSpec = { kind: null, h2, h1, h0, coef: 0 };
                if (startProbe && startProbe.stage === 2) {
                    const field = new Float64Array(size2D);
                    for (let n = 0; n < size2D; n++) field[n] = convergedT[n] - startProbe.full[n];
                    timeSpec = { kind: "given", h2, h1, h0, coef: 0, field };
                } else if (stepIsBdf2 && stepCountInPhase >= 2 && h0 > MIN_TIME_STEP_S && h1 > MIN_TIME_STEP_S) {
                    // слои t(n−2) … t(n+1) уже внутри фазы (её начальный слой — правый предел после
                    // скачка граничных условий): оценка есть и на первом шаге после пробы
                    const w = h2 / h1;
                    timeSpec = { kind: "bdf2", h2, h1, h0, coef: (-bdfA1 - bdfA2 * Math.pow(1 + 1 / w, 3)) / (6 * bdfA0) };
                } else if (!stepIsBdf2 && stepCountInPhase >= 1 && h1 > MIN_TIME_STEP_S) {
                    timeSpec = { kind: "euler", h2, h1, h0, coef: 0 };
                } else if (!(h1 > MIN_TIME_STEP_S)) {
                    timeSpec = null;
                }
                advanceGridError(convergedT, prevT, time + dt, dtStep, stepIsBdf2 ? bdfA2 / bdfA0 : 0, timeSpec, targetStepInfo);
                if (meanTargetC != null && currentPhase === "heating" && (forceStop || simulationMaxTime - (time + dt) < MIN_TIME_STEP_S)) {
                    // Конец нагрева: скорость нагрева в узлах — из самого уравнения шага
                    // ([E(n+1) − E(n) − история]/dt = L(T)), поэтому точна при любом шаге
                    const T = targetStepInfo ? targetStepInfo.fullT : convergedT, rate = new Float64Array(size2D);
                    for (let k = 0; k < size2D; k++) rate[k] = (enthalpyDiff(T[k], prevT[k]) - (stepIsBdf2 ? bdfHistoryTerm[k] : 0)) / (dtStep * heatCapacityAt(T[k]));
                    gridErr.rate = [Float64Array.from(rate), rate];
                    if (h1 > MIN_TIME_STEP_S) {
                        const older = gridErr.layers[1];
                        heatingEndCurvature = 0;
                        for (let i = 0; i <= lastX; i++) heatingEndCurvature = Math.max(heatingEndCurvature, Math.abs(timeSecondDerivative(T[i * strideX], prevT[i * strideX], older[i * strideX], h2, h1)));
                    }
                }
                if (timeSpec && timeSpec.kind === "given") {
                    for (let i = 0; i <= lastX; i++) currentStepTimeErr = Math.max(currentStepTimeErr, Math.abs(timeSpec.field[i * strideX]));
                } else if (Number.isFinite(gridErr.stepTimeErrAxis)) {
                    currentStepTimeErr = gridErr.stepTimeErrAxis;
                }
            }
        }

        // --- Фиксация принятого шага и обновление регистров времени ---
        t_nm2 = t_nm1;
        t_nm1 = currentPhase === "heating" ? time : coolingTimeElapsed;
        t_n = t_nm1 + dt;
        stepCountInPhase++;
        countTimeSteps++;
        prevAcceptedDt = dt;
        smoothHistorySteps++;
        const probeStage = startProbe ? startProbe.stage : 0;
        if (probeStage === 2) { startProbe = null; startProbeDoneInPhase = true; }
        if (currentPhase === "heating") {
            trackHeatingPeak(buffers[newIdx], time + dt);
            time += dt;
        } else coolingTimeElapsed += dt;
        // последняя точка фазы — всегда: иначе график обрывался бы до секунды раньше конца нагрева или гибки
        const phaseDone = (currentPhase === "cooling" ? totalCoolingTime - coolingTimeElapsed : simulationMaxTime - time) < MIN_TIME_STEP_S;
        logHistoryGlobal(time + coolingTimeElapsed, forceStop || phaseDone, buffers[newIdx]);
        // --- Рост области по ширине (только когда 1D-столбцы догнали 2D) ---
        if (planY) {
            logStep(dtStep, stepIsBdf2 ? bdfA2 / bdfA0 : 0, targetStepInfo ? targetStepInfo.alpha : 1);
            // между полушагами пробы первого шага — нет: их сумма сравнивается с целым шагом узел в узел
            if (probeStage !== 1) growDomainIfNeeded(buffers[newIdx], newIdx, dtStep);
        }
        // --- Отчет о прогрессе в UI ---
        if (onProgress) {
            const phaseFraction = currentPhase === "heating"
                ? heatingShare * clamp(time / expectedHeatingS, 0, 1)
                : heatingShare + (1 - heatingShare) * (totalCoolingTime > 0 ? clamp(coolingTimeElapsed / totalCoolingTime, 0, 1) : 1);
            // доля нагрузки: сделанное / (сделанное + остаток прогноза по оставшейся доле фаз) — прогноз
            // основного расчёта неточен (×0.5…2), но его вес убывает к концу; без прогноза (1D) — доля фаз
            const remainingCpu = (1 - phaseFraction) * mainCpuPredicted;
            const currentPercent = Math.max(lastReportedPercent, mainCpuPredicted > 0
                ? Math.floor(100 * totalCpuUnits / (totalCpuUnits + remainingCpu))
                : Math.floor(100 * phaseFraction));
            const nowMs = performance.now();
            if (currentPercent >= lastReportedPercent + PROGRESS_REPORT_STEP_PERCENT || (currentPercent === 100 && lastReportedPercent < 100)) {
                const accuracyMetrics = buildAccuracyMetrics(cfg.mode, maxLinearResidual, maxPicardConvergenceErrorC, gridErrorResult(), cfgGiven.errorTargetK);
                const shouldAbort = onProgress(currentPercent, {
                    calculationTimeMs: nowMs - calculationStart,
                    cpuWorkloadUnits: totalCpuUnits,
                    accuracy: accuracyMetrics,
                    iterations: {
                        totalTimeSteps: countTimeSteps,
                        heatingTimeSteps: heatingTimeSteps || countTimeSteps,
                        rejectedTimeSteps: countRejectedSteps,
                        totalPicardIterations
                    }
                });
                if (shouldAbort === true) {
                    status = { type: "abort", message: `Abort: outer load limit at ${currentPercent}% (${currentPhase})` };
                    const lastPicardDeltaK = Math.abs(lastIterMaxSignedDiff);
                    if (lastPicardDeltaK > maxPicardConvergenceErrorC) maxPicardConvergenceErrorC = lastPicardDeltaK;
                    break;
                }
                lastReportedPercent = currentPercent;
            }
        }
// --- Переключение фазы или завершение ---
        if (forceStop && currentPhase === "heating") {
            // Шаг принят: переводим счётчик, чтобы профиль нагрева брался из ТОЛЬКО ЧТО
            // посчитанного (и интерполированного) состояния, а не из предыдущего шага
            step++;
            if (totalCoolingTime > 0) {
                reachedTarget = true;
                switchToCoolingPhase();
                continue;
            }
            break;
        }
// --- Регулятор следующего шага времени dt ---
        // Допуск этого шага. Ошибка шага доходит до момента использования результата (конец нагрева,
        // конец паузы) ослабленной примерно в e^(−λΔ) раз: λ — скорость затухания набранной ошибки по
        // времени (из её переноса), Δ — время до этого момента. На всю фазу допускается timeToleranceK:
        // шагу — его доля по времени, делённая на ослабление, но не больше самого допуска
        let stepTimeTol = phaseTimeToleranceK();
        {
            let remain, elapsed;
            if (currentPhase === "heating") {
                elapsed = time;
                remain = simulationMaxTime - time;
                if (targetType !== "time" && targetK != null) {
                    const cNew = criticalValueK(buffers[newIdx], targetType, gridX.x, Nx, strideX, idxTop, idxBot);
                    const rate = (cNew - criticalValueK(buffers[curIdx], targetType, gridX.x, Nx, strideX, idxTop, idxBot)) / dt;
                    if (rate > 0) remain = Math.min(remain, Math.max(0, (targetK - cNew) / rate));
                }
            } else {
                elapsed = coolingTimeElapsed;
                remain = Math.max(0, totalCoolingTime - coolingTimeElapsed);
            }
            // λ ≥ 0: без источников ошибка в задаче теплопроводности не растёт (принцип максимума);
            // отрицательная оценка — артефакт отношения норм за один шаг BDF2 (история добавляет вклад).
            // Пока λ не измерена (начало расчёта), ослабление неизвестно — шагу допускается весь допуск,
            // как и пробе на старте фазы (иначе допуск выходил крошечным и шаг после пробы обваливался)
            if (Number.isFinite(gridErr.decayRate)) {
                const lambda = Math.max(0, gridErr.decayRate);
                const phaseTime = elapsed + remain;
                const share = phaseTime > 0 ? dt / phaseTime : 1;
                stepTimeTol = Math.min(stepTimeTol, stepTimeTol * share * Math.exp(lambda * remain));
            }
        }
        // Локальная ошибка ∝ dt² у Эйлера и ∝ dt³ у BDF2
        const dtAccuracy = (currentStepTimeErr > 0)
            ? dt * (stepIsBdf2 ? Math.cbrt(stepTimeTol / currentStepTimeErr) : Math.sqrt(stepTimeTol / currentStepTimeErr))
            : dt * BDF2_MAX_STEP_RATIO;
        // Отдельных «физических» ограничений шага нет: попадание в цель и порог разложения
        // решаются точным пересчётом шага до события, ошибку по времени держит регулятор
        const maxGrowthAllowed = residualOut.value > 1e-11
            ? 1.0
            // рост — до предела, при котором следующий шаг ещё считается по BDF2
            : BDF2_MAX_STEP_RATIO;
        dt = clamp(dtAccuracy, dt * DT_MIN_SUCCESS_SHRINK, dt * maxGrowthAllowed);
        if (probeStage === 1) {
            // второй полушаг — тоже Эйлер и той же длины
            dt = startProbe.h * 0.5;
            smoothHistorySteps = 0;
            startProbe.stage = 2;
        }
        step++;
        currentStepCpuUnits = 0;
    }
// --- 7.6. Формирование итоговых температурных профилей и отчета ---
    const finalCurIdx = step % 3;
    if (!heatingProfileC) heatingProfileC = exportFieldC(buffers[finalCurIdx]);
    if (!heatingXCoords) heatingXCoords = Array.from(gridX.x);
    const NxHeating = heatingXCoords.length;
    const pauseProfileC = exportFieldC(buffers[finalCurIdx]);
    if (heatingProfileC.length !== NxHeating * Ny) {
        // Столбцы, вошедшие в 2D во время паузы: профиль конца нагрева — из их 1D-истории
        const full = new Float64Array(NxHeating * Ny);
        for (let i = 0; i < NxHeating; i++) {
            for (let j = 0; j < Ny; j++) {
                full[i * Ny + j] = j < heatingActiveNy
                    ? heatingProfileC[i * heatingActiveNy + j]
                    : heatingReservoirC[outerColumn[j]][i];
            }
        }
        heatingProfileC = full;
    }
    if (currentPhase === "heating") {
        reachedTarget = targetType === "time"
            ? time >= targetValue
            : (targetK == null ? false : isTargetReached2D(buffers[finalCurIdx], Nx, strideX, target, targetK, null, gridX.x));
    }
    if (status && status.type === "error") {
        return makeError(status.message || "Simulation broke prematurely.", {
            heatingTimeSeconds: time,
            coolingTimeSeconds: coolingTimeElapsed,
            status
        });
    }
    // Найденный момент цели и сдвиг конца нагрева (средняя при гибке — точно на цель)
    const accuracyMetrics = buildAccuracyMetrics(cfg.mode, maxLinearResidual, maxPicardConvergenceErrorC, gridErrorResult(), cfgGiven.errorTargetK);
    const meanTarget = meanTargetC != null && gridErr.rate && reachedTarget ? (() => {
        const T = buffers[finalCurIdx], S = gridErr.rate[1];
        const axis = (valueAt) => Float64Array.from({ length: Nx }, (_, i) => valueAt(i * strideX));
        const offsetK = meanAcrossThickness(axis((k) => T[k] + correctionAt(k) - 273.15), gridX.x) - meanTargetC;
        const rateKps = meanAcrossThickness(axis((k) => S[k]), gridX.x);
        // сдвиг — ещё один шаг Эйлера: его ошибка ½·Δt²·T″ должна быть неразличима на фоне погрешности расчёта
        const shiftS = -offsetK / rateKps, errorK = 0.5 * shiftS * shiftS * heatingEndCurvature;
        const fits = rateKps > 0 && time + shiftS > 0 && time + shiftS <= maxTimeSeconds
            && errorK <= Math.max(ERROR_RESOLUTION_K, CENTER_SHIFT_ERROR_SHARE * accuracyMetrics.errorBoundC);
        return fits ? { offsetK: 0, rateKps, shiftS, errorK } : { offsetK, rateKps, shiftS: 0, errorK: 0 };
    })() : null;
    const shiftS = meanTarget ? meanTarget.shiftS : 0;
    if (shiftS !== 0) {
        const S = gridErr.rate[1], endRate = heatingRateField || exportNodes((k) => S[k]), endNy = heatingRateNy || Ny;
        const zoneRate = evaluateOutputs(buffers[finalCurIdx]).zoneRateMmps;
        for (let i = 0; i < NxHeating; i++) for (let j = 0; j < endNy; j++) heatingProfileC[i * Ny + j] += shiftS * endRate[i * endNy + j];
        const pauseRate = exportNodes((k) => S[k]);
        for (let k = 0; k < pauseProfileC.length; k++) pauseProfileC[k] += shiftS * pauseRate[k];
        if (Number.isFinite(zoneRate)) accuracyMetrics.bendZoneBoundaryPosMm += shiftS * zoneRate;
        // пик поверхности — по шагам до нового конца нагрева и в нём самом
        Object.assign(heatingPeak, { K: -Infinity, topK: -Infinity, bottomK: -Infinity });
        for (const [t, topK, bottomK] of surfaceMaxima) if (t < Math.min(time, time + shiftS)) notePeak(topK, bottomK, t);
        const rowMaxK = (i) => { let m = -Infinity; for (let j = 0; j < Ny; j++) m = Math.max(m, heatingProfileC[i * Ny + j]); return m + 273.15; };
        notePeak(rowMaxK(0), rowMaxK(NxHeating - 1), time + shiftS);
        if (history) {
            // история: до нового конца нагрева — как была, конец нагрева и пауза сдвигаются вместе с ним
            const kept = history.time.map((t, k) => k).filter((k) => history.time[k] >= time || history.time[k] < time + shiftS);
            const moved = (k) => history.time[k] >= time;
            const heaterC = (h, k) => (history.time[k] === time && history.topHeaterC[k] !== null ? getDynamicHeaterTempK(mach.heaters[h], ambT, time + shiftS) - 273.15 : null);
            const next = {
                topHeaterC: kept.map((k) => heaterC(0, k) ?? history.topHeaterC[k]),
                bottomHeaterC: kept.map((k) => heaterC(1, k) ?? history.bottomHeaterC[k])
            };
            for (const key of Object.keys(historyRate)) next[key] = kept.map((k) => history[key][k] + (moved(k) ? shiftS * historyRate[key][k] : 0));
            next.time = kept.map((k) => history.time[k] + (moved(k) ? shiftS : 0));
            Object.assign(history, next);
        }
    }
    // перегрев: в сообщении — максимум за нагрев, когда и где он был (к концу нагрева может уйти)
    if (status?.type === "warn" && Number.isFinite(heatingPeak.K) && heatingPeak.K >= decompTempK) {
        status = {
            type: "warn",
            code: "overheated",
            params: { side: heatingPeak.side, value: Number((heatingPeak.K - 273.15).toFixed(1)), timeS: heatingPeak.timeS, limit: material.decompositionTemp },
            message: `Degradation! The ${heatingPeak.side} surface reaches ${(heatingPeak.K - 273.15).toFixed(1)} °C at ${formatTime(heatingPeak.timeS)} of heating — above the decomposition temperature ${material.decompositionTemp} °C.`
        };
    }
    // скорость роста контролируемой температуры в момент достижения цели (К/с)
    accuracyMetrics.heatingRateKps = heatingRateKps;
    // сдвиг времени нагрева на 1 K ошибки температуры (с/К)
    accuracyMetrics.heatingTimePerKelvinS = heatingRateKps > 0 ? 1 / heatingRateKps : null;
    // ошибка средней при гибке: части ошибки и сдвиг конца нагрева
    const meanParts = accuracyMetrics.axisMeanErrorParts;
    const meanErrorK = meanParts ? combinedError(meanParts.thicknessC, meanParts.widthC, meanParts.timeC) + (meanTarget?.errorK || 0) : 0;
    // допуск времени нагрева (с): шире заданного только близко к равновесию с ТЭНами
    const timeRateKps = limits.meanK > 0 ? meanTarget?.rateKps : heatingRateKps;
    const timeLimitK = (limits.meanK > 0 || limits.timeS > 0) && timeRateKps > 0 ? heatingTimeLimitK(cfgGiven.heatingTimeToleranceS, timeRateKps) : null;
    accuracyMetrics.heatingTimeToleranceS = budget && timeLimitK > 0 ? timeLimitK / timeRateKps : null;
    // Время нагрева — с поправкой; история (графики по времени) растягивается на ту же долю процента, чтобы
    // конец нагрева на ней совпадал с временем нагрева
    const eventTimeC = corrected && gridErr.heatingTime ? time + gridErr.heatingTime.signedS : time;
    const heatingTimeC = eventTimeC + shiftS;
    if (history && time > 0 && eventTimeC !== time) {
        history.time = history.time.map((t) => (t <= time ? (t === time ? eventTimeC : t * eventTimeC / time) : t + eventTimeC - time));
    }
    const warnings = [];
    mach.heaters.forEach((heater, i) => {
        const limit = radiationGainLimit(heater, material.emissivity);
        if (heater.radiationGain > limit) {
            warnings.push({ code: "radiationGain", params: { gain: heater.radiationGain, heater: i === 0 ? "top" : "bottom", limit: Number(limit.toFixed(2)) } });
        }
    });
    // Нагрев близок к равновесию с ТЭНами: время нагрева сильно зависит от малых отклонений температуры
    // (параметров модели, регулятора, цеха) — точное число здесь обманчиво
    if (reachedTarget && accuracyMetrics.heatingTimePerKelvinS > HEATING_TIME_SENSITIVITY_WARNING_S_PER_K) {
        warnings.push({ code: "nearEquilibrium", params: { seconds: Math.round(accuracyMetrics.heatingTimePerKelvinS) } });
    }
    if (domainLimitReached) {
        warnings.push({ code: "domainWidth", params: { width: Math.round(activeY[lastY]) } });
    }
    // Сетки подобраны дешёвыми расчётами (1D по толщине, грубый 2D по ширине): полный расчёт может
    // выйти за цель. Если не помогло и уплотнение плана — сообщаем, когда превышение различимо
    let planRefined = false;
    if (budget) {
        // превышение в пределах разрешения плана (выбор числа узлов на шаг в любую сторону: вилка
        // в два шага) — не предупреждение
        const resolutionK = Math.max(ERROR_RESOLUTION_K, 2 * budget.resolutionK);
        if (accuracyMetrics.errorBoundC - limits.temperatureK > resolutionK) {
            warnings.push({ code: "errorExceeds", params: { error: Number(accuracyMetrics.errorBoundC.toFixed(3)), limit: limits.temperatureK } });
        }
        const tolS = accuracyMetrics.heatingTimeToleranceS;
        const timeErrorS = limits.meanK > 0 ? meanErrorK / timeRateKps : accuracyMetrics.heatingTimeErrorS;
        if (tolS > 0 && timeErrorS - tolS > resolutionK / timeRateKps) {
            warnings.push({ code: "timeErrorExceeds", params: { error: Number(timeErrorS.toFixed(2)), limit: Number(tolS.toFixed(2)) } });
        }
        // Измеренная ошибка в долях допуска. План — прогноз по дешёвым пробам (или из кэша, подобранный при
        // другой фазе регулятора), и полный расчёт может выйти за допуск — тогда план уплотняется
        const ratio = errorToToleranceRatio(limits.meanK > 0 && timeLimitK > 0 ? meanErrorK / timeLimitK : 0);
        const finished = reachedTarget && status?.type !== "abort" && status?.type !== "error";
        if (finished && ratio > 1 && refinements < MAX_PLAN_REFINEMENTS) {
            const plan = { budget: currentPlan.budget.refine(ratio) };
            if (cacheKey) rememberPlan(cacheKey, plan);
            if (planHolder) planHolder.plan = plan;
            if (deferRefinement) planRefined = true;
            else {
                const again = simulate2DHeating({
                    ...args, plan, refinements: refinements + 1,
                    // первый расчёт уже дошёл до 100 % — прогресс не возвращается назад
                    onProgress: onProgress && ((_percent, info) => onProgress(100, info))
                });
                if (again?.temperatureProfile) {
                    again.technicalMetrics.calculationTimeMs = performance.now() - calculationStart;
                    again.technicalMetrics.cpuWorkloadUnits += totalCpuUnits;
                    return again;
                }
            }
        }
    }
    const result = {
        heatingTimeSeconds: heatingTimeC,
        ...(planRefined && { planRefined }),
        // цель по средней при гибке: оставшееся отклонение (0 — убрано сдвигом конца нагрева), его скорость, сдвиг
        ...(meanTarget && { meanTarget }),
        coolingTimeSeconds: coolingTimeElapsed,
        reachedTarget,
        // Ширина, до которой дошла расчётная область (мм; 0 — режим 1D)
        // Полуширина расчётной области, до которой дошёл рост (мм); 0 — режим 1D
        domainHalfWidthMm: cfg.is1D ? 0 : activeY[activeY.length - 1],
        status: status || { type: "ok" },
        warnings: [...warnings, ...gridWarnings(accuracyMetrics)],
        // максимум температуры за нагрев: °C, момент от начала нагрева (с), поверхность
        heatingPeakTemperature: Number.isFinite(heatingPeak.K)
            ? {
                valueC: heatingPeak.K - 273.15, timeSeconds: Math.min(heatingPeak.timeS * eventTimeC / time, heatingTimeC), side: heatingPeak.side,
                topC: heatingPeak.topK - 273.15, bottomC: Number.isFinite(heatingPeak.bottomK) ? heatingPeak.bottomK - 273.15 : null
            }
            : null,
        ...(storeHistory && { history: { ...history, heaterCurveC: { top: heaterCurveC(mach.heaters[0], ambT, heatingTimeC), bottom: heaterCurveC(mach.heaters[1], ambT, heatingTimeC) } } }),
        ...(simulation.exportErrorFields && { errorSnapshots: [gridErr.heatingEnd, gridErr.now].filter(Boolean).map((o) => ({ axis: o.axis, zone: o.zone, crit: gridErr.heatingTime && (o === gridErr.heatingEnd || !gridErr.heatingEnd) ? { ...gridErr.heatingTime, timeS: time + gridErr.heatingTime.signedS } : null })) }),
        temperatureProfile: {
            yCoordinatesMm: Array.from(gridY.y),
            Ny,
            heating: { xCoordinatesMm: heatingXCoords, Nx: NxHeating, T: heatingProfileC },
            pause: { xCoordinatesMm: Array.from(gridX.x), Nx, T: pauseProfileC }
        },
        technicalMetrics: {
            calculationTimeMs: performance.now() - calculationStart,
            cpuWorkloadUnits: totalCpuUnits,
            accuracy: accuracyMetrics,
            iterations: {
                totalTimeSteps: countTimeSteps,
                heatingTimeSteps: heatingTimeSteps || countTimeSteps,
                rejectedTimeSteps: countRejectedSteps,
                totalPicardIterations
            },
            // Сетки: узлов по толщине на нагреве и в паузе, по ширине (итоговая область), интервалов зоны нагрева
            grid: {
                nodesXHeating: NxHeating,
                nodesXPause: Nx,
                nodesY: Ny,
                zoneIntervalsY: cfg.is1D ? 0 : planY.inner.length - 1
            }
        }
    };
    // прерванный расчёт не полный — в серию не идёт
    if (runKey && status?.type !== "abort") {
        runCache.set(runKey, { searchCpuUnits: new Set([searchCpuUnits]), mainCpuUnits: totalCpuUnits - searchCpuUnits, warnings, result });
    }
    return result;
}
