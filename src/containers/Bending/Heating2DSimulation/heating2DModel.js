/**
 * Optimized 2D transient FULLY IMPLICIT finite-difference heating and cooling model for opaque plastics (PVC).
 * Features dynamic spatial grid generation concentrated around intense physical gradient zones (5-8 mm).
 * The width of the 2D domain is not set: it grows during the run as far as lateral heat reaches
 * (outer columns are pre-computed as 1D columns and join the 2D domain when needed).
 * 1D mode (through thickness only) is selected with simulation.oneDimensional = true.
 *
 * temperatureProfile: y-coordinates are shared; 'heating' (end of heating) and 'pause' (moment of bending)
 * each carry their own through-thickness grid (the grid is rebuilt when heating ends).
 *
 * PERFORMANCE-SAFE SOLVER WORK COUNTERS ADDED VIA REGISTERS/STACK LET VARIABLES.
 *
 * Update: Error metrics shifted to LOCALLY-ORIENTED approach (Honest Center with 2D diffusion consideration).
 * CPU load minimized (error calculations executed in O(1) per step).
 */

// ============================================================================
// 1. КОНСТАНТЫ И ПАРАМЕТРЫ КОНФИГУРАЦИИ
// ============================================================================

export const ACCURACY_MODES = ["fast", "optimal", "accurate"];

export const LIMITS = {
    // Допустимая ошибка сетки по толщине X (К): число узлов по толщине подбирается под неё
    // (значения соответствуют прежним плотностям 2.5 / 5.25 / 7.5 на листе 4 мм с паузой 8 с)
    gridErrorXK: [0.35, 0.08, 0.04],
    gridDensityY: [0.5844, 0.9091, 1.2338],    // Плотность сетки по ширине Y: интервалов на мм зоны нагрева
    // Допуск ошибки по времени (К) в моменты использования результата — конец нагрева и конец паузы.
    // Верхняя граница: шагам он распределяется так, будто ошибки всех шагов складываются в одну сторону,
    // поэтому итоговая ошибка по времени обычно в несколько раз меньше. Значения пресетов — предварительные
    timeToleranceK: [2.45, 0.09, 0.03],
};

// Геометрия и физика процесса
export const SIGMA = 5.670374419e-8;

// Ограничения сетки и памяти
const MAX_NODES_X = 300;
const MAX_NODES_Y = 500;
const MAX_BAND_MATRIX_ELEMENTS = 15000000;
const MIN_GEOMETRIC_STEP_MM = 0.000001;
const MIN_GRID_NODES_X = 5;
// Сетка по ширине Y строится без заданной ширины области:
//  - зона нагрева [0, Z] (Z — конец перехода горячего воздуха проёма, из геометрии короба):
//    gridDensityY · Z интервалов, сгущение там, где по ширине меняется облучённость от ТЭНа;
//  - за зоной — кандидаты внешних столбцов (шаг растёт в GRID_CANDIDATE_GROWTH_Y раз). Каждый
//    кандидат с начала расчёта считается как 1D-столбец по толщине (без боковой теплопроводности):
//    это его собственный нагрев от коробов. Когда крайний 2D-столбец заметно отличается от своего
//    1D-двойника (боковое тепло дошло до края), в 2D добавляется следующий кандидат.
//    Температура нового столбца — из его 1D-истории.
const MIN_ZONE_INTERVALS_Y = 4;
// Контраст сгущения: во сколько раз узлы у края проёма гуще, чем вдали (10…15 — результат одинаков)
const RADIATION_GRADIENT_WEIGHT_Y = 10;
export const GRID_CANDIDATE_GROWTH_Y = 1.3;   // рост шага между внешними столбцами
export const MAX_DOMAIN_HALF_WIDTH_MM = 150;  // предел области (численный предохранитель)
const FIRST_OUTER_STEP_FACTOR = 2;            // первый шаг за зоной нагрева — вдвое крупнее последнего шага в ней
// Допуск роста: край может отличаться от своего 1D-двойника не больше, чем текущая оценка
// ошибки сетки (точнее режим — раньше растёт область), но не меньше 0.1 K
const RESERVOIR_STRIDE = 3;                   // 1D-столбцы продвигаются раз в 3 принятых шага
const RESERVOIR_MAX_ITERATIONS = 3;

// Ограничения солвера и времени расчета
// Прогресс сообщается при росте на этот шаг (%). Раньше был таймер 40 мс — из-за него
// решения оптимизатора (ранние обрывы) зависели от скорости ПК и прогоны не повторялись
const PROGRESS_REPORT_STEP_PERCENT = 2;
const MAX_TOTAL_TIME_STEPS = 100000;
const MAX_CONSECUTIVE_REJECTIONS = 12;
// Предохранитель от зацикливания итераций Пикара (не настройка: обычно сходятся за 2–7 итераций,
// при отсутствии сходимости цикл прерывается раньше — по скорости сходимости)
const MAX_PICARD_ITERATIONS = 40;
// Разрешение оценки ошибки, K: ошибки показываются и сравниваются оптимизатором до 0,001 K.
// Итерации Пикара останавливаются, когда оценка оставшейся ошибки итераций меньше разрешения:
// недоделанные итерации не должны быть различимы в оценке точности (иначе она скачет
// от расчёта к расчёту в зависимости от числа итераций)
export const ERROR_RESOLUTION_K = 0.001;
// Нагрузка (cpuWorkloadUnits) считается в «операциях умножения-сложения» решателя и переноса ошибки:
// 1 единица ≈ 1,2 нс на типичном ПК, т.е. 1 млн единиц ≈ 1,2 мс расчёта
const MAX_TOTAL_CPU_UNITS = 40000000000;

// Регулятор шага по времени. Шаг выбирается по ошибке (без запаса: шаги по ошибке не отклоняются,
// запас был бы тем же, что меньший timeToleranceK). Пределы изменения шага за один шаг сглаживают
// скачки оценки ошибки; без них нагрузка при той же ошибке в среднем на 3 % больше, местами на 35 %
const DT_MAX_GROWTH_FACTOR = 1.45;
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

// Базовые математические утилиты
const clamp = (v, min, max) => (v < min ? min : (v > max ? max : v));
const toKelvin = c => c + 273.15;
const validPositive = v => Number.isFinite(v) && v > 0;

// ============================================================================
// 2. ВАЛИДАЦИЯ И НАСТРОЙКИ СЕТКИ
// ============================================================================

export function normalizeMachine(machine) {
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

export function validateSimulationParams({ thicknessMm, material, machine, simulation }) {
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
            if (!validPositive(h.boxOpeningWidthMm)) {
                errors.push(`Heater[${idx}].boxOpeningWidthMm must be a positive number.`);
            }
            if (!validPositive(h.boxOpeningDistanceMm)) {
                errors.push(`Heater[${idx}].boxOpeningDistanceMm must be a positive number.`);
            }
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
        if (!simulation.target || !["time", "minTemperature", "surfaceTemperature"].includes(simulation.target.type) || !Number.isFinite(simulation.target.value)) {
            errors.push("target must be { type: 'time' | 'minTemperature' | 'surfaceTemperature', value }.");
        }
    }

    if (errors.length > 0) {
        return { isValid: false, errors };
    }

    const am = simulation.accuracyMode;
    if (am && typeof am === "object") {
        const is1DMode = simulation.oneDimensional === true;
        if (!validPositive(am.gridErrorXK)) {
            errors.push("Invalid custom parameter: gridErrorXK must be a positive number.");
        }
        if (!is1DMode && !validPositive(am.gridDensityY)) {
            errors.push("Invalid custom parameter: gridDensityY must be a positive number.");
        }
        if (!validPositive(am.timeToleranceK)) {
            errors.push("Invalid custom parameter: timeToleranceK must be a positive number.");
        }
    }

    return errors.length > 0 ? { isValid: false, errors } : { isValid: true };
}

// Пределы плотности по ширине для оптимизатора (интервалов на мм зоны нагрева): шаг — один интервал,
// минимум — наименьшее число интервалов, которое модель строит (ниже него — та же сетка)
export function getGridDensityLimitsY(machine) {
    const sizeMm = getHeatedZoneEndMm(machine);
    return validPositive(sizeMm)
        ? { min: MIN_ZONE_INTERVALS_Y / sizeMm, step: 1 / sizeMm }
        : { min: NaN, step: NaN };
}

// Конец зоны нагрева по ширине (мм): берём максимум из верхней и нижней конвективных зон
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

// Интерполяция Лагранжа по n ближайшим узлам xs в точке xq: номера узлов и веса
function lagrangeStencil(xs, xq, n) {
    let k = 0;
    while (k < xs.length - 2 && xs[k + 1] < xq) k++;
    let first = Math.min(Math.max(0, k - ((n >> 1) - 1)), xs.length - n);
    if (first < 0) first = 0;
    const nodes = [], w = [];
    for (let a = 0; a < n; a++) {
        let p = 1;
        for (let b = 0; b < n; b++) if (b !== a) p *= (xq - xs[first + b]) / (xs[first + a] - xs[first + b]);
        nodes.push(first + a);
        w.push(p);
    }
    return { nodes, w };
}

function uniformCoordinatesX(thicknessMm, intervals) {
    return Array.from({ length: intervals + 1 }, (_, i) => i === intervals ? thicknessMm : thicknessMm * i / intervals);
}

// Расстановка узлов по толщине. Схема второго порядка: вклад ячейки в ошибку ∝ h²·|T''|, и при
// заданном числе узлов ошибка наименьшая, когда этот вклад одинаков во всех ячейках: плотность узлов
// ρ ∝ √|T''|. По уравнению теплопроводности T'' = Ṫ/α — узлы гуще там, где температура меняется
// быстрее: у поверхностей сразу после выключения нагрева (слой остывания толщиной √(α·t)).
// Ошибка оценивается по всей толщине, поэтому кривизна — по всей толщине, без весов по месту.
// profile — расчёт, по которому берётся кривизна: максимум |T''| в конце нагрева и в момент гибки
function curvatureCoordinatesX(profile, intervals) {
    const { Ny } = profile;
    // √|T''| каждой фазы на её сетке
    const densities = [profile.heating, profile.pause].map(({ xCoordinatesMm: px, T }) => {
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
function searchGridX({ thicknessMm, material, machine, simulation }, targetK) {
    let coords = uniformCoordinatesX(thicknessMm, MIN_GRID_NODES_X);
    let stage = "uniform";      // uniform → rough (по грубому профилю) → curvature
    let failedBelow = 0;        // наибольшее число интервалов, где цель не достигнута
    let best = null;            // наименьшее число интервалов с достигнутой целью
    let cpuUnits = 0;
    for (;;) {
        const intervals = coords.length - 1;
        const run = simulate2DHeating({
            thicknessMm,
            material,
            machine,
            simulation: { ...simulation, oneDimensional: true, accuracyMode: { gridErrorXK: targetK, gridDensityY: 1, timeToleranceK: Number.MAX_VALUE } },
            gridCoordinatesX: coords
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
        const phaseOf = (r) => ({ heatingTimeSeconds: r.heatingTimeSeconds, heatingSteps: r.technicalMetrics.iterations.heatingTimeSteps, totalSteps: r.technicalMetrics.iterations.totalTimeSteps });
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
    if (!((simulation.cooling?.timeSeconds || 0) > 0)) return single;
    let cpuUnits = single.cpuUnits;
    const heatParams = { ...params, simulation: { ...simulation, cooling: { ...simulation.cooling, timeSeconds: 0 } } };
    const steps = { heat: single.heatingSteps, pause: Math.max(1, single.totalSteps - single.heatingSteps) };
    const nPause0 = single.coords.length - 1;
    // доля нагрева по ценам фаз; число узлов нагрева уточняется один раз по найденной сетке
    let nHeat = nPause0, heat = null;
    for (let round = 0; round < 2; round++) {
        const share = nHeat * steps.heat / (nHeat * steps.heat + nPause0 * steps.pause);
        const found = searchGridX(heatParams, share * targetK);
        if (!found) return null;
        cpuUnits += found.cpuUnits;
        const same = heat && found.coords.length === heat.coords.length;
        heat = found;
        nHeat = found.coords.length - 1;
        if (same) break;
    }
    // Сетка нагрева не мельче одной сетки — перестройка не нужна
    if (heat.coords.length >= single.coords.length) return single;
    const runWith = (pauseCoords) => {
        const r = simulate2DHeating({
            thicknessMm,
            material: params.material,
            machine: params.machine,
            simulation: { ...simulation, oneDimensional: true, accuracyMode: { gridErrorXK: targetK, gridDensityY: 1, timeToleranceK } },
            gridCoordinatesX: heat.coords,
            gridCoordinatesXPause: pauseCoords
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
            return { coords: heat.coords, pauseCoords: best.pause, errorK: best.errorK, heatingTimeSeconds: heat.heatingTimeSeconds, cpuUnits };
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
    if (best) return { coords: heat.coords, pauseCoords: best.pause, errorK: best.errorK, heatingTimeSeconds: heat.heatingTimeSeconds, cpuUnits };
    return { ...single, cpuUnits };
}

// Весовая функция сгущения узлов по ширине: у оси, где резко меняется облучение,
// и в переходе горячего воздуха проёма к цеховому
function makeGridWeightY(geometry) {

    // Узлы сгущаются там, где по ширине меняется облучённость от ТЭНа (край проёма короба):
    // здесь резче всего меняется подвод тепла, и именно эти узлы определяют точность на оси y = 0.
    // Сгущение в переходе конвекции и у оси на точность у оси не влияет (проверено по эталону)
    const profile = makeViewFactorProfile(geometry);
    const gradStep = 1e-3;
    const radiationGradientAt = (posMm) => Math.abs(profile(posMm + gradStep) - profile(Math.max(0, posMm - gradStep))) / (posMm + gradStep - Math.max(0, posMm - gradStep));
    let maxRadiationGradient = 0;
    const scanEndMm = geometry.widthMm / 2 + 4 * geometry.distanceMm;
    for (let p = 0; p <= scanEndMm; p += 0.05) maxRadiationGradient = Math.max(maxRadiationGradient, radiationGradientAt(p));
    return (posMm) => 1.0 + (maxRadiationGradient > 0
        ? RADIATION_GRADIENT_WEIGHT_Y * radiationGradientAt(posMm) / maxRadiationGradient
        : 0);
}

// Сетка по готовым координатам узлов Y (шаги, половинные ячейки, обратные интервалы)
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

// Узлы зоны нагрева [0, Z]: на интервал приходится одинаковый «вес» (densityY интервалов на мм
// в среднем, дробное число допустимо — последний интервал зоны просто крупнее, не больше 1.5 обычных)
function buildZoneCoordinatesY(zoneEndMm, densityY, geometry) {
    const weight = makeGridWeightY(geometry);
    const steps = 4096;
    const h = zoneEndMm / steps;
    const cumulative = new Float64Array(steps + 1);
    let prev = weight(0);
    for (let i = 1; i <= steps; i++) {
        const cur = weight(i * h);
        cumulative[i] = cumulative[i - 1] + 0.5 * (prev + cur) * h;
        prev = cur;
    }
    const intervalsReal = Math.max(MIN_ZONE_INTERVALS_Y, densityY * zoneEndMm);
    const perInterval = cumulative[steps] / intervalsReal;
    const fullNodes = Math.max(MIN_ZONE_INTERVALS_Y - 1, Math.floor(intervalsReal - 0.5));
    const y = [0];
    let k = 0;
    for (let n = 1; n <= fullNodes; n++) {
        const target = perInterval * n;
        while (k < steps && cumulative[k + 1] < target) k++;
        const c0 = cumulative[k], c1 = cumulative[Math.min(steps, k + 1)];
        y.push((k + (c1 > c0 ? (target - c0) / (c1 - c0) : 0)) * h);
    }
    y.push(zoneEndMm);
    // Номинальный шаг у конца зоны (по весовой функции) — плавно зависит от плотности,
    // в отличие от последнего, дробного интервала
    y.nominalEndStepMm = perInterval / weight(zoneEndMm);
    return y;
}

// Узлы зоны нагрева [0, Z] по весовой функции и кандидаты внешних столбцов за ней
export function buildGridPlanY(machine, densityY) {
    const zoneEndMm = getHeatedZoneEndMm(machine);
    const inner = buildZoneCoordinatesY(zoneEndMm, densityY, getHeaterGeometry(machine.heaters[0]));
    // Кандидаты: первый шаг вдвое крупнее номинального шага у конца зоны, дальше растёт
    const candidates = [zoneEndMm];
    let h = FIRST_OUTER_STEP_FACTOR * inner.nominalEndStepMm / GRID_CANDIDATE_GROWTH_Y;
    while (candidates[candidates.length - 1] < MAX_DOMAIN_HALF_WIDTH_MM && candidates.length < MAX_NODES_Y) {
        h *= GRID_CANDIDATE_GROWTH_Y;
        candidates.push(Math.min(MAX_DOMAIN_HALF_WIDTH_MM, candidates[candidates.length - 1] + h));
    }
    return { zoneEndMm, inner, candidates };
}

function create1DStubGridY() {
    return {
        y: new Float64Array([0.0]),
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
// Шаг с учётом конца интервала фиксированной длины (remaining): последний шаг — ровно до конца,
// а если до конца меньше двух шагов — остаток пополам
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

function lagrangeWeights4(nodes, at) {
    const w = new Float64Array(4);
    for (let a = 0; a < 4; a++) {
        let L = 1;
        for (let b = 0; b < 4; b++) if (b !== a) L *= (at - nodes[b]) / (nodes[a] - nodes[b]);
        w[a] = L;
    }
    return w;
}

function lagrangeDerivWeights4(nodes, at) {
    const d = new Float64Array(4);
    for (let a = 0; a < 4; a++) {
        let sum = 0;
        for (let b = 0; b < 4; b++) {
            if (b === a) continue;
            let prod = 1 / (nodes[a] - nodes[b]);
            for (let c = 0; c < 4; c++) if (c !== a && c !== b) prod *= (at - nodes[c]) / (nodes[a] - nodes[c]);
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

export function getHeaterGeometry(heater) {
    return {
        widthMm: heater.boxOpeningWidthMm,
        distanceMm: heater.boxOpeningDistanceMm
    };
}
// Коэффициент облучённости точки листа на расстоянии y от оси ТЭНа (normalize — отнести к y = 0)
export function makeViewFactorProfile(geometry, normalize = false) {
    const h = geometry.distanceMm;
    const a = geometry.widthMm / 2;
    // 2D, элементарная полоска листа → полоса-проём шириной 2a на высоте h (метод скрещённых нитей)
    const f = (y) => 0.5 * ((y + a) / Math.hypot(h, y + a) - (y - a) / Math.hypot(h, y - a));
    if (!normalize) return f;
    const f0 = f(0);
    return (y) => f(y) / f0;
}
export function getNonlinearViewFactors(yCoordinatesMm, geometry) {
    const Ny = yCoordinatesMm.length;
    const viewFactors = new Float64Array(Ny);
    const profile = makeViewFactorProfile(geometry);
    for (let j = 0; j < Ny; j++) viewFactors[j] = profile(yCoordinatesMm[j]);
    return viewFactors;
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
const makeError = (message, extra = {}) => ({
    status: { type: "error", message },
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
    const isCustom = mode === "custom";
    const modeIdx = !isCustom ? ACCURACY_MODES.indexOf(mode) : 1;
    const am = isStringMode ? null : rawMode;
    const gridErrorXK = isCustom ? (am?.gridErrorXK ?? LIMITS.gridErrorXK[modeIdx]) : LIMITS.gridErrorXK[modeIdx];
    const densityY = isCustom ? (am?.gridDensityY ?? LIMITS.gridDensityY[modeIdx]) : LIMITS.gridDensityY[modeIdx];
    const timeToleranceK = isCustom
        ? (am?.timeToleranceK ?? LIMITS.timeToleranceK[modeIdx])
        : LIMITS.timeToleranceK[modeIdx];
    return {
        mode,
        gridErrorXK,
        densityY,
        timeToleranceK,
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
function makeAmbientLoss(viewFactors, epsS) {
    const loss = new Float64Array(viewFactors.length);
    for (let j = 0; j < loss.length; j++) loss[j] = epsS * SIGMA * Math.max(0, 1 - viewFactors[j]);
    return loss;
}
function createBoundaryContext(mach, material, gridY, ambT) {
    const Ny = gridY.nodeCount;
    const ambientTemperatureK = toKelvin(ambT);
    const ambientTemperatureK_4 = Math.pow(ambientTemperatureK, 4);

    const epsS = material.emissivity;
    const epsH_top = mach.heaters[0].heaterEmissivity;
    const epsH_bot = mach.heaters[1].heaterEmissivity;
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
    for (let j = 0; j < Ny; j++) {
        const yMm = gridY.y[j];
        const wTop = smoothStepCosine(yMm, slotTop.halfWidthMm, slotTop.transitionEndMm);
        convWeightsTop[j] = wTop;
        precalcConvTopH[j] = wTop * hTop + (1 - wTop) * hAmbTop;

        const wBot = smoothStepCosine(yMm, slotBot.halfWidthMm, slotBot.transitionEndMm);
        convWeightsBot[j] = wBot;
        precalcConvBotH[j] = wBot * hBot + (1 - wBot) * hAmbBot;
    }

    const viewFactorsTop = getNonlinearViewFactors(gridY.y, getHeaterGeometry(mach.heaters[0]));
    const viewFactorsBot = getNonlinearViewFactors(gridY.y, getHeaterGeometry(mach.heaters[1]));
    const ctx = {
        mach,
        ambT,
        Ny,
        viewFactorsTop,
        viewFactorsBot,
        // Излучение листа в окружение через долю полусферы, не занятую проёмом короба
        radLossTop: makeAmbientLoss(viewFactorsTop, epsS),
        radLossBot: makeAmbientLoss(viewFactorsBot, epsS),
        T_top_K: 0,
        T_bot_K: 0,
        T_top_K_4: 0,
        T_bot_K_4: 0,
        ambientTemperatureK,
        ambientTemperatureK_4,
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

function buildAccuracyMetrics(mode, maxLinearResidual, maxPicardError, outputs) {
    // Ошибки сетки и шага по времени — одно поле ошибки (уравнение переноса, со знаком);
    // остаток итераций Пикара — независимая добавка
    const totalErrorScore = Math.hypot(maxPicardError, outputs.total);
    return {
        accuracyMode: mode,
        linearResidual: maxLinearResidual,
        picardConvergenceErrorC: maxPicardError,
        timeIntegrationErrorC: outputs.T,
        spatialGridErrorC: outputs.grid,
        spatialGridErrorXC: outputs.X,
        spatialGridErrorYC: outputs.Y,
        spatialGridErrorXHeatingEndC: outputs.XHeatingEnd,
        spatialGridErrorXEndC: outputs.XEnd,
        // в единицах результата
        heatingTimeErrorS: outputs.heatingTimeErrorS,
        heatingTimeErrorPercent: outputs.heatingTimeErrorPercent,
        bendingZoneBoundaryErrorMm: outputs.zoneMm,
        bendingZoneBoundaryErrorPercent: outputs.zonePercent,
        totalErrorScore,
        // Оценка сверху без гашения частей (сумма модулей частей в одной точке + остаток Пикара)
        errorBoundC: outputs.bound + maxPicardError,
        formatted: `Score: ${totalErrorScore.toFixed(2)}`
    };
}

// Минимум температуры по толщине (на оси y = 0) — минимум непрерывного профиля, а не только узлов:
// у самого холодного узла через него и двух соседей строится парабола, берётся её вершина,
// если она лежит между соседями. Иначе момент достижения цели зависел бы от того, попал ли узел
// в точку минимума
function minAcrossThicknessK(T, xCoords, Nx, strideX) {
    let iMin = 0;
    let minK = T[0];
    for (let i = 1; i < Nx; i++) {
        const v = T[i * strideX];
        if (v < minK) { minK = v; iMin = i; }
    }
    if (iMin === 0 || iMin === Nx - 1) return minK;
    const x0 = xCoords[iMin - 1], x1 = xCoords[iMin], x2 = xCoords[iMin + 1];
    const f0 = T[(iMin - 1) * strideX], f1 = minK, f2 = T[(iMin + 1) * strideX];
    const d01 = (f1 - f0) / (x1 - x0), d12 = (f2 - f1) / (x2 - x1);
    const a = (d12 - d01) / (x2 - x0);
    if (a <= 0) return minK;
    const b = d01 - a * (x0 + x1);
    const xv = -b / (2 * a);
    if (xv <= x0 || xv >= x2) return minK;
    const vertex = f1 + (xv - x1) * (d01 + a * (xv - x0)) ;
    return Math.min(minK, vertex);
}

// Величина, по которой проверяется цель нагрева: минимум по толщине (на оси) или
// наибольшая из температур поверхностей
function criticalValueK(T, targetType, xCoords, Nx, strideX, idxTop, idxBot) {
    return targetType === "minTemperature"
        ? minAcrossThicknessK(T, xCoords, Nx, strideX)
        : Math.max(T[idxTop], T[idxBot]);
}

// Снимок решённого полушага пробы: решение и LU — чтобы повторить шаг без пересчёта
function probeSnapshot(sol, LU, res, pic) {
    return { sol: Float64Array.from(sol), LU: Float64Array.from(LU), res, pic };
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
export function simulate2DHeating({ thicknessMm, material, machine, simulation, storeHistory = false, onProgress, gridCoordinatesX = null, gridCoordinatesXPause = null }) {
    const calculationStart = performance.now();

    // --- 7.1. Валидация входных данных ---
    const validation = validateSimulationParams({ thicknessMm, material, machine, simulation });
    if (!validation.isValid) return makeError(validation.errors.join(" "));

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
    const cfg = resolveSimulationConfig(simulation);
    // Узлы по толщине: заданные (расчёты подбора сетки) или подобранные под допустимую ошибку
    const autoX = gridCoordinatesX ? null : autoCoordinatesX({ thicknessMm, material, machine, simulation }, cfg.gridErrorXK);
    if (!gridCoordinatesX && !autoX) return makeError("Grid X selection failed.");
    const coordinatesX = gridCoordinatesX || autoX.coords;
    // Сетка по толщине на паузу (перестройка в конце нагрева); null — та же, что на нагреве
    const coordinatesXPause = gridCoordinatesX ? gridCoordinatesXPause : (autoX.pauseCoords || null);
    let Nx = coordinatesX.length;
    // Сетка по ширине: узлы зоны нагрева сразу в 2D, внешние столбцы — кандидаты (растут по ходу расчёта)
    const planY = cfg.is1D ? null : buildGridPlanY(mach, cfg.densityY);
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
    let gridY = cfg.is1D ? create1DStubGridY() : gridFromCoordinatesY(activeY);
// --- 7.3. Инициализация буферов СЛАУ и предвычислений ---
    const initT = simulation.temperatures.initialC;
    const ambT = simulation.temperatures.ambientC;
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
    let bc = createBoundaryContext(mach, material, gridY, ambT);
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
    const ASSEMBLY_COST_PER_NODE = 128;
    //  перенос ошибки (оценка точности) на шаге: источники в узле — реконструкция по 4 узлам в точках
    //  Гаусса и на гранях по обеим осям, свойства материала, производные по времени — ≈ 300 операций
    //  на узел; плюс 3–4 подстановки с готовым разложением (поля X, Y, T и затухание). Он занимает
    //  треть-половину времени расчёта — без него нагрузка не отражала бы реальную цену шага
    const ERROR_SOURCE_COST_PER_NODE = 300;
    let CHORD_PASS_CPU_COST = size2D * (2 * bandWidth + ASSEMBLY_COST_PER_NODE);
    let PICARD_PASS_CPU_COST = size2D * bandWidth * bandWidth + CHORD_PASS_CPU_COST;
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
                        q = hConv * (air - Tk) + radBase * f * (heaterK4 - T4) + loss * (bc.ambientTemperatureK_4 - T4);
                        dq = -hConv - 4 * (radBase * f + loss) * T3;
                    } else {
                        q = hCooling * (bc.ambientTemperatureK - Tk) + bc.radFactorAmbient * (bc.ambientTemperatureK_4 - T4);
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
            if (maxDelta < ERROR_RESOLUTION_K) break;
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
        const tol = cfg.timeToleranceK;
        // Только уменьшаем: при ошибке меньше допуска старт остаётся на масштабе прогрева ячейки
        // (больший первый шаг дал бы ошибку старта до самого допуска, а она к моменту гибки не успевает затухнуть)
        let h = h0, err = probeErr(h), prev = null;
        if (err <= tol) return h0;
        // Корень err(h) = tol по секущей в логарифмах (показатель q — по двум пробам, до второй —
        // нижняя граница). Возвращается наибольший опробованный шаг, у которого ошибка в допуске;
        // если такого нет — шаг с гарантией по нижней границе q
        let best = 0;
        for (let k = 0; k < MAX_PICARD_ITERATIONS && err > 0 && Math.abs(err - tol) > ERROR_RESOLUTION_K; k++) {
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
    let idxMid = ((Nx - 1) >> 1) * strideX;
    let idxBot = lastX * strideX;
    // Перевод поля из внутренней нумерации в наружную (i·Ny + j), в °C
    const exportFieldC = (src) => {
        const out = new Float64Array(size2D);
        for (let i = 0; i < Nx; i++) {
            for (let j = 0; j < Ny; j++) out[i * Ny + j] = src[i * strideX + j * strideY] - 273.15;
        }
        return out;
    };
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
    let countTimeSteps = 0;
    let countRejectedSteps = 0;
    let countConsecutiveRejectedSteps = 0;
    let totalPicardIterations = 0;
    // Подбор сетки по толщине — часть работы расчёта
    let totalCpuUnits = autoX ? autoX.cpuUnits : 0;
    let currentStepCpuUnits = 0;
    let heatingProfileC = null;
    let heatingXCoords = null;      // сетка по толщине конца нагрева (после неё сетка перестраивается)
    let heatingReservoirC = null;
    let heatingActiveNy = 0;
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

    // buffer — состояние, соответствующее моменту currentAbsoluteTime
    // (в основном цикле это только что посчитанный шаг, а не buffers[step % 3])
    const logHistoryGlobal = (currentAbsoluteTime, force = false, buffer = null) => {
        if (!storeHistory || !history) return;
        if (history.time.length > 0 && history.time[history.time.length - 1] === currentAbsoluteTime) return;
        if (!force && (currentAbsoluteTime - lastLoggedTime < 1.0)) return;

        const currentBuffer = buffer || buffers[step % 3];
        history.time.push(currentAbsoluteTime);
        history.frontSurfaceC.push(currentBuffer[idxTop] - 273.15);
        history.centerC.push(currentBuffer[idxMid] - 273.15);
        history.backSurfaceC.push(currentBuffer[idxBot] - 273.15);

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
    const maxHeatingPercent = simulation.maxHeatingPercent ?? (totalCoolingTime > 0 ? 95 : 99);
    const coolingWeightRange = 100 - maxHeatingPercent;
    const totalRangeHeating = targetValue - initT;
    const invTargetValueTime = targetValue > 0 ? (1.0 / targetValue) : 0.0;
    const invMaxTimeSeconds = maxTimeSeconds > 0 ? (1.0 / maxTimeSeconds) : 0.0;
    const invTotalCoolingTime = totalCoolingTime > 0 ? (1.0 / totalCoolingTime) : 0.0;
    let lastReportedPercent = -PROGRESS_REPORT_STEP_PERCENT;
    const switchToCoolingPhase = () => {
        currentPhase = "cooling";
        gridErr.heatingEnd = gridErr.now;
        const currentBuffer = buffers[step % 3];
        if (planY) {
            // 1D-столбцы догоняют конец нагрева и запоминаются: столбцы, вошедшие в 2D позже,
            // берут профиль конца нагрева из своей 1D-истории
            flushReservoir();
            heatingReservoirC = reservoir.map((col) => col && Array.from(col, (v) => v - 273.15));
            heatingActiveNy = Ny;
        }
        heatingProfileC = exportFieldC(currentBuffer);
        heatingXCoords = Array.from(gridX.x);
        heatingTimeSteps = countTimeSteps;
        if (coordinatesXPause) remeshX(coordinatesXPause);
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

    // --- 7.4a. Динамическая ширина области: 1D-столбцы-кандидаты и рост 2D-области ---
    // reservoir[c] — профиль по толщине кандидата c (К), считается без боковой теплопроводности.
    // activeCandidate[j] — индекс кандидата для 2D-столбца j (−1 — узел зоны нагрева).
    const candY = planY ? planY.candidates : [];
    const reservoir = candY.map(() => new Float64Array(Nx).fill(initTK));
    const activeCandidate = activeY.map(() => -1);
    if (planY) activeCandidate[activeCandidate.length - 1] = 0; // край зоны нагрева = кандидат 0
    let edgeCandidate = 0;              // кандидат, совпадающий с краем 2D-области
    let reservoirPendingDt = 0;
    let reservoirStepCount = 0;
    let domainLimitReached = false;
    const bcCand = planY ? createBoundaryContext(mach, material, gridFromCoordinatesY(candY.length > 1 ? candY : [candY[0], candY[0] + 1]), ambT) : null;
    let resA = new Float64Array(Nx), resB = new Float64Array(Nx), resC = new Float64Array(Nx), resR = new Float64Array(Nx), resT = new Float64Array(Nx);

    // Неявный шаг Эйлера для 1D-столбцов от края до конца списка кандидатов (прогонка по толщине)
    const advanceReservoir = (dtR) => {
        if (dtR <= 0) return;
        const heating = currentPhase === "heating";
        if (heating) updateBoundaryContextForTime(bcCand, time);
        for (let c = edgeCandidate; c < candY.length; c++) {
            const Told = reservoir[c];
            resT.set(Told);
            for (let it = 0; it < RESERVOIR_MAX_ITERATIONS; it++) {
                for (let i = 0; i <= lastX; i++) {
                    const Tk = resT[i];
                    const props = matModel.get(Tk - 273.15, Told[i] - 273.15);
                    const volHeatCap = props.density * props.cp;
                    const dtk = dtR * props.k;
                    let a = 0, cc = 0, b = volHeatCap, r = Told[i] * volHeatCap;
                    if (i > 0 && i < lastX) {
                        a = -dtk * invDxH[i] * invDxL[i];
                        cc = -dtk * invDxH[i] * invDxR[i];
                        b -= a + cc;
                    } else {
                        const top = i === 0;
                        const coeffNext = dtk * invDxH[i] * (top ? invDxR[i] : invDxL[i]);
                        if (top) cc = -coeffNext; else a = -coeffNext;
                        b += coeffNext;
                        const T2 = Tk * Tk, T3 = T2 * Tk, T4 = T2 * T2;
                        let q, dq;
                        if (heating) {
                            const f = top ? bcCand.viewFactorsTop[c] : bcCand.viewFactorsBot[c];
                            const hConv = top ? bcCand.precalcConvTopH[c] : bcCand.precalcConvBotH[c];
                            const air = top ? bcCand.precalcConvTopAir[c] : bcCand.precalcConvBotAir[c];
                            const radBase = top ? bcCand.radFactorTopBase : bcCand.radFactorBotBase;
                            const heaterK4 = top ? bcCand.T_top_K_4 : bcCand.T_bot_K_4;
                            const loss = top ? bcCand.radLossTop[c] : bcCand.radLossBot[c];
                            q = hConv * (air - Tk) + radBase * f * (heaterK4 - T4) + loss * (bcCand.ambientTemperatureK_4 - T4);
                            dq = -hConv - 4 * (radBase * f + loss) * T3;
                        } else {
                            q = hCooling * (bcCand.ambientTemperatureK - Tk) + bcCand.radFactorAmbient * (bcCand.ambientTemperatureK_4 - T4);
                            dq = -hCooling - 4 * bcCand.radFactorAmbient * T3;
                        }
                        b -= dtR * invDxH[i] * dq;
                        r += dtR * invDxH[i] * (q - dq * Tk);
                    }
                    resA[i] = a; resB[i] = b; resC[i] = cc; resR[i] = r;
                }
                for (let i = 1; i <= lastX; i++) {
                    const m = resA[i] / resB[i - 1];
                    resB[i] -= m * resC[i - 1];
                    resR[i] -= m * resR[i - 1];
                }
                let maxDelta = 0;
                let next = resR[lastX] / resB[lastX];
                maxDelta = Math.abs(next - resT[lastX]);
                resT[lastX] = next;
                for (let i = lastX - 1; i >= 0; i--) {
                    next = (resR[i] - resC[i] * resT[i + 1]) / resB[i];
                    maxDelta = Math.max(maxDelta, Math.abs(next - resT[i]));
                    resT[i] = next;
                }
                const units = Nx * (ASSEMBLY_COST_PER_NODE + 8);
                totalCpuUnits += units;
                if (maxDelta < ERROR_RESOLUTION_K) break;
            }
            Told.set(resT);
        }
    };
    const flushReservoir = () => {
        advanceReservoir(reservoirPendingDt);
        reservoirPendingDt = 0;
    };

    // Добавить в 2D столбец кандидата c: перестройка раскладки и перенос полей
    const addColumn = (c) => {
        const oldNy = Ny, oSX = strideX, oSY = strideY;
        const oldBuffers = buffers;
        activeY.push(candY[c]);
        activeCandidate.push(c);
        edgeCandidate = c;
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
        buffers = oldBuffers.map((ob) => {
            const nb = new Float64Array(size2D);
            for (let i = 0; i < Nx; i++) {
                for (let j = 0; j < oldNy; j++) nb[i * strideX + j * strideY] = ob[i * oSX + j * oSY];
                nb[i * strideX + lastY * strideY] = reservoir[c][i];
            }
            return nb;
        });
        remapGridErrorFields(oSX, oSY, oldNy);
        matrixA = new Float64Array(size2D * abRowStride);
        matrixLU = new Float64Array(size2D * abRowStride);
        chordResidual = new Float64Array(size2D);
        rhsVec = new Float64Array(size2D);
        solverX = new Float64Array(size2D);
        origDiag = {
            c: new Float64Array(size2D), w: new Float64Array(size2D), e: new Float64Array(size2D),
            n: new Float64Array(size2D), s: new Float64Array(size2D)
        };
        precalc = precomputeSolverIndices(size2D, bandWidth);
        bc = createBoundaryContext(mach, material, gridY, ambT);
        if (currentPhase === "heating") updateBoundaryContextForTime(bc, time);
        CHORD_PASS_CPU_COST = size2D * (2 * bandWidth + ASSEMBLY_COST_PER_NODE);
        PICARD_PASS_CPU_COST = size2D * bandWidth * bandWidth + CHORD_PASS_CPU_COST;
        MAX_ALLOWED_STEP_CPU_UNITS = PICARD_PASS_CPU_COST * 40;
        idxMid = ((Nx - 1) >> 1) * strideX;
        idxBot = lastX * strideX;
        bdfHistoryTerm = new Float64Array(size2D);
    };

    // Перестройка сетки по толщине (конец нагрева → пауза). Поля переносятся кубической интерполяцией
    // Лагранжа по 4 ближайшим узлам старой сетки; ошибка самой интерполяции — разность с интерполяцией
    // по 5 узлам (на порядок точнее) — добавляется к ошибке сетки по толщине. 1D-столбцы-кандидаты
    // переносятся так же; профиль конца нагрева остаётся на своей сетке
    const remeshX = (newCoords) => {
        const oldX = gridX.x, oSX = strideX, oSY = strideY;
        const s4 = Array.from(newCoords, (xq) => lagrangeStencil(oldX, xq, 4));
        const s5 = Array.from(newCoords, (xq) => lagrangeStencil(oldX, xq, 5));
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
            for (const k of ERROR_PARTS) gridErr.e[k] = gridErr.e[k].map(remapField);
            for (const layer of gridErr.e.X) for (let idx = 0; idx < size2D; idx++) layer[idx] += interpErr[idx];
            for (const k of ["X", "Y"]) gridErr.m[k] = gridErr.m[k].map(remapField);
            gridErr.layers = gridErr.layers ? gridErr.layers.map(remapField) : null;
            gridErr.rhs = gridErr.sol = null;
        }
        gridErr.planX = null;
        gridErr.planY = null;
        gridErr.mReset = true;
        gridErr.carryOnly = null;
        buffers = buffers.map(remapField);
        for (let c = 0; c < reservoir.length; c++) {
            const col = reservoir[c];
            reservoir[c] = Float64Array.from(newCoords, (_, i) => at(s4[i], (n) => col[n]));
        }
        resA = new Float64Array(Nx); resB = new Float64Array(Nx); resC = new Float64Array(Nx); resR = new Float64Array(Nx); resT = new Float64Array(Nx);
        matrixA = new Float64Array(size2D * abRowStride);
        matrixLU = new Float64Array(size2D * abRowStride);
        chordResidual = new Float64Array(size2D);
        rhsVec = new Float64Array(size2D);
        solverX = new Float64Array(size2D);
        origDiag = {
            c: new Float64Array(size2D), w: new Float64Array(size2D), e: new Float64Array(size2D),
            n: new Float64Array(size2D), s: new Float64Array(size2D)
        };
        precalc = precomputeSolverIndices(size2D, bandWidth);
        CHORD_PASS_CPU_COST = size2D * (2 * bandWidth + ASSEMBLY_COST_PER_NODE);
        PICARD_PASS_CPU_COST = size2D * bandWidth * bandWidth + CHORD_PASS_CPU_COST;
        MAX_ALLOWED_STEP_CPU_UNITS = PICARD_PASS_CPU_COST * 40;
        idxMid = ((Nx - 1) >> 1) * strideX;
        idxBot = lastX * strideX;
        bdfHistoryTerm = new Float64Array(size2D);
        // Перестройка: интерполяция полей ≈ подстановка с готовыми весами на узел
        totalCpuUnits += size2D * (ASSEMBLY_COST_PER_NODE + 9 * ERROR_PARTS.length);
    };

    // Допуск — текущая оценка ошибки расчёта на оси и границе зоны: обрезка области не должна
    // давать больше, чем уже даёт дискретизация
    const growthToleranceK = () => gridErrorResult().total;

    // Боковое тепло дошло до края (2D-край отличается от своего 1D-двойника больше допуска) —
    // следующий кандидат становится 2D-столбцом
    const growDomainIfNeeded = (T) => {
        const tol = growthToleranceK();
        let deviation = 0;
        for (let i = 0; i < Nx; i++) {
            deviation = Math.max(deviation, Math.abs(T[i * strideX + lastY * strideY] - reservoir[edgeCandidate][i]));
        }
        if (deviation <= tol) return;
        if (edgeCandidate >= candY.length - 1) {
            domainLimitReached = true;
            return;
        }
        addColumn(edgeCandidate + 1);
    };

// --- 7.4b. Ошибка расчёта: уравнение переноса ошибки ---
    // Ошибка e = T(точное) − T(расчёт) подчиняется тому же уравнению теплопроводности, что и сама
    // температура, с источником — невязкой схемы. Источники считаются по самому решению:
    //  - сетка по толщине X и по ширине Y: по кубической реконструкции через 4 соседних узла
    //    (по ширине — зеркально через ось) — поток через грани ячейки (точный k(T)·dT/dn минус
    //    разностный), узловое значение минус среднее по ячейке, по ширине ещё подвод тепла
    //    с поверхности (интеграл по ячейке минус значение в узле);
    //  - шаг по времени: локальная ошибка BDF2 (C·dt³·E‴/c) или неявного Эйлера (−dt²/2·E″/c) в каждом
    //    узле — по энтальпии E, для которой записана схема (c — теплоёмкость шага), производные по
    //    времени — по разделённым разностям последних слоёв; первый шаг фазы
    //    (сразу после скачка граничных условий, истории ещё нет) — удвоением шага: разность решения
    //    двумя полушагами и пробного решения одним шагом;
    //  - шаг достижения цели: поле на нём — линейная интерполяция между слоями, её ошибка
    //    −α(1−α)/2·dt²·T″.
    // e переносится той же матрицей шага (уже разложенной LU): ошибка копится и выравнивается
    // теплопроводностью, как в реальности. Три части (X, Y, время) ведутся отдельно и складываются
    // как независимые (√ суммы квадратов). Итог — |e| там и тогда, где модель выдаёт результат: на оси y = 0 и на границе зоны
    // гибки (изотерма T min формования) в конце нагрева и в конце паузы. Отсюда же ошибка в единицах
    // результата: время прогрева δt = −e/(dT/dt) в момент достижения цели, граница зоны δy = e/|dT/dy|
    const ERROR_PARTS = ["X", "Y", "T"];
    const gridErr = {
        planX: null, planY: null,
        e: null,          // по частям: [e(n−1), e(n)]
        m: null,          // смещение ячейки (узел минус среднее) по X и Y: [m(n−1), m(n)]
        layers: null,     // T(n−1), T(n−2) — для производных по времени
        timeSourceSkip: 0,
        rhs: null, sol: null,
        now: null,        // на текущий момент
        heatingEnd: null, // снимок в конце нагрева
        heatingTime: null // ошибка времени прогрева, с
    };
    const emptyOutputs = () => ({ X: 0, Y: 0, T: 0, grid: 0, total: 0, bound: 0, zoneMm: 0, zonePercent: 0 });
    const gridErrorResult = () => {
        const b = gridErr.now || emptyOutputs();
        const a = gridErr.heatingEnd;
        const r = { ...b };
        if (a) for (const k of Object.keys(r)) r[k] = Math.max(a[k], b[k]);
        // ошибка по толщине отдельно в конце нагрева и в конце расчёта (для подбора сеток по фазам)
        r.XHeatingEnd = a ? a.X : b.X;
        r.XEnd = b.X;
        r.heatingTimeErrorS = gridErr.heatingTime ? gridErr.heatingTime.seconds : null;
        r.heatingTimeErrorPercent = gridErr.heatingTime ? gridErr.heatingTime.percent : null;
        return r;
    };
    const formingBoundaryK = (Number.isFinite(material.minFormingTemp) ? material.minFormingTemp : material.glassTransitionTemp) + 273.15;
    const GAUSS2 = [0.5 - 0.5 / Math.sqrt(3), 0.5 + 0.5 / Math.sqrt(3)];

    // План реконструкции по одной оси: для каждой ячейки — точки Гаусса (интеграл по ячейке),
    // правая и левая грани; для каждой точки — 4 узла и веса Лагранжа для значения и производной
    const buildReconstructionPlan = (coords, mirrorAtStart, endMm, skipLast) => {
        const n = coords.length;
        const pts = [];
        const cellFirst = new Int32Array(n + 1), cellWidth = new Float64Array(n);
        for (let c = 0; c < n; c++) {
            cellFirst[c] = pts.length;
            if (c >= n - skipLast) continue;
            const lo = c === 0 ? coords[0] : 0.5 * (coords[c - 1] + coords[c]);
            const hi = c === n - 1 ? endMm : 0.5 * (coords[c] + coords[c + 1]);
            cellWidth[c] = hi - lo;
            for (const [a, b] of [[lo, coords[c]], [coords[c], hi]]) {
                if (b - a <= 0) continue;
                for (const g of GAUSS2) pts.push({ pos: a + (b - a) * g, w: 0.5 * (b - a), kind: 0 });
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
    const buildPlanY = () => {
        const plan = buildReconstructionPlan(gridY.y, true, 0, 2);
        const subY = [];
        const subIndex = new Int32Array(plan.kind.length).fill(-1);
        for (let p = 0; p < plan.kind.length; p++) if (plan.kind[p] === 0) { subIndex[p] = subY.length; subY.push(plan.pos[p]); }
        plan.subIndex = subIndex;
        plan.bcSub = subY.length >= 2 ? createBoundaryContext(mach, material, gridFromCoordinatesY(subY), ambT) : null;
        gridErr.planY = plan;
    };
    const surfaceFluxAt = (B, s, top, Tk) => {
        const T4 = Tk * Tk * Tk * Tk;
        if (currentPhase === "heating") {
            return top
                ? B.precalcConvTopH[s] * (B.precalcConvTopAir[s] - Tk) + B.radFactorTopBase * B.viewFactorsTop[s] * (B.T_top_K_4 - T4) + B.radLossTop[s] * (B.ambientTemperatureK_4 - T4)
                : B.precalcConvBotH[s] * (B.precalcConvBotAir[s] - Tk) + B.radFactorBotBase * B.viewFactorsBot[s] * (B.T_bot_K_4 - T4) + B.radLossBot[s] * (B.ambientTemperatureK_4 - T4);
        }
        return hCooling * (B.ambientTemperatureK - Tk) + B.radFactorAmbient * (B.ambientTemperatureK_4 - T4);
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
        for (const k of ERROR_PARTS) gridErr.e[k] = gridErr.e[k].map(remap);
        for (const k of ["X", "Y"]) gridErr.m[k] = gridErr.m[k].map(remap);
        // слои истории — тоже; у нового столбца её нет: временной источник в нём не считается,
        // пока не накопятся свои слои (2 шага). В остальной области он считается как обычно
        gridErr.layers = gridErr.layers ? gridErr.layers.map(remap) : null;
        gridErr.newColumnsFrom = oldNy;
        gridErr.timeSourceSkip = 2;
        gridErr.rhs = gridErr.sol = null;
    };
    const allocErrorFields = (Told) => {
        const z = () => new Float64Array(size2D);
        if (!gridErr.e) {
            gridErr.e = { X: [z(), z()], Y: [z(), z()], T: [z(), z()] };
            gridErr.m = { X: [z(), z()], Y: [z(), z()] };
        }
        if (!gridErr.layers) gridErr.layers = [Float64Array.from(Told), Float64Array.from(Told)];
        if (!gridErr.rhs) {
            gridErr.rhs = { X: z(), Y: z(), T: z() };
            gridErr.sol = { X: z(), Y: z(), T: z() };
            gridErr.mNew = { X: z(), Y: z() };
        }
    };
    // timeSpec: { kind: "bdf2" | "euler" | null, h2, h1, h0, coef } — схема и шаги последних слоёв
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
        const E = gridErr.e, Mf = gridErr.m, R = gridErr.rhs, MN = gridErr.mNew;
        const [L1, L2] = gridErr.layers;
        if (!gridErr.carryOnly || gridErr.carryOnly.length !== size2D) {
            gridErr.carryOnly = new Float64Array(size2D);
            gridErr.carryRhs = new Float64Array(size2D);
        }
        const RC = gridErr.carryRhs;
        let axisTau = 0;
        const useTime = timeSpec && timeSpec.kind;
        const noHistoryFrom = gridErr.timeSourceSkip > 0 ? gridErr.newColumnsFrom : Ny;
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
                const volHeatCap = props.density * props.cp;
                const jBase = j * strideY;
                // --- сетка по толщине X ---
                let srcX, mX;
                {
                    let integral = 0, fluxR = 0;
                    for (let p = PX.cellFirst[i]; p < PX.cellFirst[i + 1]; p++) {
                        if (PX.kind[p] === 2) continue; // левая грань — правая грань предыдущей ячейки
                        r4(T, PX, p, jBase, strideX);
                        const v = r4Out[0], d = r4Out[1];
                        if (PX.kind[p] === 0) integral += PX.weight[p] * v;
                        else fluxR = kAt(v) * d;
                    }
                    let fluxL = faceFluxX[j];
                    faceFluxX[j] = fluxR;
                    const h = PX.cellWidth[i];
                    mX = integral / h - T[idx];
                    const discR = i < lastX ? props.k * (T[idx + strideX] - T[idx]) / (X[i + 1] - X[i]) : 0;
                    const discL = i > 0 ? props.k * (T[idx] - T[idx - strideX]) / (X[i] - X[i - 1]) : 0;
                    // на поверхности поток через внешнюю грань — граничное условие, одинаковое в обоих
                    if (i === 0) fluxL = 0;
                    if (i === lastX) fluxR = 0;
                    srcX = ((fluxR - fluxL) - (discR - discL)) * 1e6 / h; // К/мм → К/м и /мм → /м
                }
                // --- сетка по ширине Y ---
                let srcY = 0, mY = 0;
                if (PY && j < Ny - 2) {
                    let integral = 0, fluxR = 0, qIntegral = 0;
                    for (let p = PY.cellFirst[j]; p < PY.cellFirst[j + 1]; p++) {
                        if (PY.kind[p] === 2) continue; // левая грань — правая грань предыдущей ячейки
                        r4(T, PY, p, iBase, strideY);
                        const v = r4Out[0], d = r4Out[1];
                        if (PY.kind[p] === 0) {
                            integral += PY.weight[p] * v;
                            if (surface && PY.bcSub) qIntegral += PY.weight[p] * surfaceFluxAt(PY.bcSub, PY.subIndex[p], i === 0, v);
                        } else fluxR = kAt(v) * d;
                    }
                    const fluxL = j > 0 ? faceFluxY : 0;
                    faceFluxY = fluxR;
                    const h = PY.cellWidth[j];
                    mY = integral / h - T[idx];
                    const discR = props.k * (T[idx + strideY] - T[idx]) / (Y[j + 1] - Y[j]);
                    const discL = j > 0 ? props.k * (T[idx] - T[idx - strideY]) / (Y[j] - Y[j - 1]) : 0;
                    srcY = ((fluxR - fluxL) - (discR - discL)) * 1e6 / h;
                    if (surface && PY.bcSub) srcY += invDxH[i] * (qIntegral / h - surfaceFluxAt(bc, j, i === 0, T[idx]));
                }
                // --- шаг по времени: локальная ошибка схемы, К ---
                let tau = 0;
                if (useTime && j < noHistoryFrom) {
                    // измеренная ошибка (удвоение шага) — уже ошибка решения, а не невязка: добавляется после решения
                    tau = timeSpec.kind === "given"
                        ? 0
                        : timeSpec.kind === "bdf2"
                            ? timeSpec.coef * h2 * h2 * h2 * timeThirdDerivative(T[idx], Told[idx], L1[idx], L2[idx], h2, h1, h0, volHeatCap * (T[idx] - Told[idx]), volHeatCap)
                            : -0.5 * h2 * h2 * timeSecondDerivative(T[idx], Told[idx], L1[idx], h2, h1, volHeatCap * (T[idx] - Told[idx]), volHeatCap);
                }
                // перенос накопленной ошибки (BDF2: с вкладом предыдущего слоя) и смещение ячейки
                const eX1 = E.X[1][idx], eY1 = E.Y[1][idx], eT1 = E.T[1][idx];
                // после перестройки сетки смещение ячейки отсчитывается заново от новой сетки (иначе
                // разница смещений старых и новых ячеек ушла бы в ошибку как источник)
                const mReset = gridErr.mReset;
                const mX1 = mReset ? mX : Mf.X[1][idx], mY1 = mReset ? mY : Mf.Y[1][idx];
                const mX0 = mReset ? mX : Mf.X[0][idx], mY0 = mReset ? mY : Mf.Y[0][idx];
                R.X[idx] = volHeatCap * (eX1 + historyFactor * (eX1 - E.X[0][idx]))
                    + dtStepNow * srcX - volHeatCap * ((mX - mX1) - historyFactor * (mX1 - mX0));
                R.Y[idx] = volHeatCap * (eY1 + historyFactor * (eY1 - E.Y[0][idx]))
                    + dtStepNow * srcY - volHeatCap * ((mY - mY1) - historyFactor * (mY1 - mY0));
                RC[idx] = volHeatCap * (eT1 + historyFactor * (eT1 - E.T[0][idx]));
                R.T[idx] = RC[idx] + volHeatCap * tau;
                if (j === 0 && Math.abs(tau) > axisTau) axisTau = Math.abs(tau);
                MN.X[idx] = mX;
                MN.Y[idx] = mY;
            }
        }
        gridErr.mReset = false;
        gridErr.stepTimeErrAxis = useTime && timeSpec.kind !== "given" ? axisTau : NaN;
        const S = gridErr.sol;
        // Скорость затухания уже набранной ошибки по времени: тот же перенос без нового источника.
        // По ней регулятор шага оценивает, насколько ошибка шага ослабнет к моменту использования
        {
            const C = gridErr.carryOnly;
            substituteBandMatrix(matrixLU, size2D, bandWidth, RC, C, precalc);
            let before = 0, after = 0;
            for (let n = 0; n < size2D; n++) {
                before = Math.max(before, Math.abs(E.T[1][n]));
                after = Math.max(after, Math.abs(C[n]));
            }
            if (before > 1e-9 && after > 0 && h2 > 0) gridErr.decayRate = -Math.log(after / before) / h2;
        }
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.X, S.X, precalc);
        if (PY) substituteBandMatrix(matrixLU, size2D, bandWidth, R.Y, S.Y, precalc); else S.Y.fill(0);
        // ошибка по времени переносится на каждом шаге (затухает так же, как X и Y), даже если источника
        // на этом шаге нет
        substituteBandMatrix(matrixLU, size2D, bandWidth, R.T, S.T, precalc);
        totalCpuUnits += size2D * (ERROR_SOURCE_COST_PER_NODE + (PY ? 4 : 3) * 2 * bandWidth);
        if (useTime && timeSpec.kind === "given") {
            const F = timeSpec.field;
            for (let i = 0; i <= lastX; i++) for (let j = 0; j < noHistoryFrom; j++) S.T[i * strideX + j * strideY] += F[i * strideX + j * strideY];
            // хода ошибки до удвоения не знаем: предыдущий слой ошибки — равный текущему,
            // иначе перенос по BDF2 продолжил бы мнимый рост от нуля
            E.T[1].set(S.T);
        }
        if (target) {
            // поле шага цели — интерполяция между слоями: и ошибка, и смещение ячейки — тоже
            const a = target.alpha;
            for (const k of ERROR_PARTS) {
                const cur = E[k][1], sol = S[k];
                for (let n = 0; n < size2D; n++) sol[n] = cur[n] + a * (sol[n] - cur[n]);
            }
            for (const k of ["X", "Y"]) {
                const cur = Mf[k][1], mn = MN[k];
                for (let n = 0; n < size2D; n++) mn[n] = cur[n] + a * (mn[n] - cur[n]);
            }
            if (timeSpec && h1 > 0) {
                const c = -0.5 * a * (1 - a) * h2 * h2;
                for (let n = 0; n < size2D; n++) S.T[n] += c * second(T[n], Told[n], L1[n]);
            }
        }
        // сдвиг слоёв: e(n−1) ← e(n) ← e(n+1); m — так же; T(n−2) ← T(n−1) ← T(n)
        for (const k of ERROR_PARTS) { const old = E[k][0]; E[k] = [E[k][1], S[k]]; S[k] = old; }
        for (const k of ["X", "Y"]) { const old = Mf[k][0]; Mf[k] = [Mf[k][1], MN[k]]; MN[k] = old; }
        L2.set(Told);
        gridErr.layers = [L2, L1];
        if (gridErr.timeSourceSkip > 0) gridErr.timeSourceSkip--;
        if (target) {
            gridErr.heatingTime = heatingTimeError(Tout, target, tNew);
            rebaseErrorsToTarget(Tout, Told, target);
        }
        gridErr.now = evaluateOutputs(Tout);
    };
    // Нагрев кончается не в заданное время, а в момент достижения цели. Ошибка в критической точке
    // сдвигает этот момент (её и показывает ошибка времени прогрева), а профиль в момент цели отличается
    // от точного только на e(x) − Ṫ(x)·e_крит/Ṫ_крит: общий уровень ошибки уходит в сдвиг момента.
    // Пауза отсчитывается от момента цели — дальше переносится ошибка именно такого профиля
    const rebaseErrorsToTarget = (Tout, Told, target) => {
        let c = target.criticalIdx;
        if (c < 0) {
            c = 0;
            for (let i = 1; i < Nx; i++) if (Tout[i * strideX] < Tout[c]) c = i * strideX;
        }
        const F = target.fullT, h = target.fullDt;
        const rateC = (F[c] - Told[c]) / h;
        if (!(rateC > 0)) return;
        for (const k of ERROR_PARTS) {
            for (const layer of gridErr.e[k]) {
                const shift = layer[c] / rateC;
                for (let n = 0; n < size2D; n++) layer[n] -= (F[n] - Told[n]) / h * shift;
            }
        }
    };
    // |e| на оси y = 0 и на границе зоны гибки; сдвиг границы δy = e/|dT/dy|
    const evaluateOutputs = (T) => {
        const eX = gridErr.e.X[1], eY = gridErr.e.Y[1], eT = gridErr.e.T[1];
        const out = emptyOutputs();
        const Y = gridY.y;
        const take = (k) => {
            const x = eX[k], y = eY[k], t = eT[k];
            out.X = Math.max(out.X, Math.abs(x));
            out.Y = Math.max(out.Y, Math.abs(y));
            out.T = Math.max(out.T, Math.abs(t));
            // Части складываются со знаком, как и в самом решении: ошибка решения — их сумма.
            // Гашение или сложение частей зависит от толщины и паузы (4 мм в паузе — гасятся,
            // 6–8 мм — складываются), знаки частей оценка определяет верно; сложение «как независимых»
            // завышало до 4 раз и занижало до 30 %
            out.grid = Math.max(out.grid, Math.abs(x + y));
            out.total = Math.max(out.total, Math.abs(x + y + t));
            // Оценка сверху при любых знаках частей — в той же точке (сумма максимумов частей завышала бы:
            // максимумы частей обычно в разных местах). Гашение частей не засчитывается: его знак
            // зависит от сценария
            out.bound = Math.max(out.bound, Math.abs(x) + Math.abs(y) + Math.abs(t));
        };
        // ось y = 0 — по всей толщине
        for (let i = 0; i <= lastX; i++) take(i * strideX);
        // граница зоны гибки — там, где самый холодный слой сечения опускается до T min формования
        // (как зона считается в интерфейсе: вся толщина не холоднее T min); ошибка — у этого слоя
        if (!cfg.is1D && Ny >= 4) {
            const coldest = (j) => {
                let iMin = 0;
                for (let i = 1; i <= lastX; i++) if (T[i * strideX + j * strideY] < T[iMin * strideX + j * strideY]) iMin = i;
                return iMin;
            };
            // Граница — по кубической интерполяции Лагранжа самого холодного слоя через 4 сечения вокруг
            // неё (с зеркалом через ось y = 0): той же точности, что и реконструкция в источниках ошибки.
            // Линейная интерполяция между сечениями сама даёт ошибку положения границы того же порядка,
            // что и сетка, и её в оценке нет. Так же границу ищет интерфейс (findFullThicknessHalfWidth)
            const cold = new Int32Array(Ny), coldK = new Float64Array(Ny);
            for (let j = 0; j < Ny; j++) { cold[j] = coldest(j); coldK[j] = T[cold[j] * strideX + j * strideY]; }
            for (let j = 0; j + 1 < Ny; j++) {
                if (!(coldK[j] >= formingBoundaryK && coldK[j + 1] < formingBoundaryK)) continue;
                const stencil = cubicStencilY(Y, j);
                const valueAt = (yy) => { let v = 0; const w = lagrangeWeights4(stencil.ys, yy); for (let m = 0; m < 4; m++) v += w[m] * coldK[stencil.cols[m]]; return v; };
                let lo = Y[j], hi = Y[j + 1];
                for (let it = 0; it < 50; it++) { const mid = 0.5 * (lo + hi); if (valueAt(mid) >= formingBoundaryK) lo = mid; else hi = mid; }
                const yMm = 0.5 * (lo + hi);
                const w = lagrangeWeights4(stencil.ys, yMm), dw = lagrangeDerivWeights4(stencil.ys, yMm);
                let x = 0, y = 0, t = 0, slope = 0;
                for (let m = 0; m < 4; m++) {
                    const c = stencil.cols[m], k = cold[c] * strideX + c * strideY;
                    x += w[m] * eX[k]; y += w[m] * eY[k]; t += w[m] * eT[k];
                    slope += dw[m] * coldK[c];
                }
                const dTdyAbs = Math.abs(slope);
                out.X = Math.max(out.X, Math.abs(x));
                out.Y = Math.max(out.Y, Math.abs(y));
                out.T = Math.max(out.T, Math.abs(t));
                const grid = Math.abs(x + y), total = Math.abs(x + y + t);
                out.grid = Math.max(out.grid, grid);
                out.total = Math.max(out.total, total);
                out.bound = Math.max(out.bound, Math.abs(x) + Math.abs(y) + Math.abs(t));
                if (dTdyAbs > 0) {
                    const dy = total / dTdyAbs;
                    out.zoneMm = Math.max(out.zoneMm, dy);
                    if (yMm > 0) out.zonePercent = Math.max(out.zonePercent, 100 * dy / yMm);
                }
                break;
            }
        }
        return out;
    };
    // Ошибка момента достижения цели: e в критической точке / скорость её нагрева
    const heatingTimeError = (T, target, tEnd) => {
        let idx = target.criticalIdx;
        if (idx < 0) { // минимум по толщине на оси
            idx = 0;
            for (let i = 1; i < Nx; i++) if (T[i * strideX] < T[idx]) idx = i * strideX;
        }
        const eX = gridErr.e.X[1][idx], eY = gridErr.e.Y[1][idx], eT = gridErr.e.T[1][idx];
        if (!(target.rateKps > 0)) return null;
        // как и итоговая ошибка — сумма частей со знаком
        const e = eX + eY + eT;
        const seconds = -e / target.rateKps;
        return { seconds, percent: tEnd > 0 ? 100 * seconds / tEnd : 0 };
    };

// --- 7.5. Основной временной цикл ---
    mainSimulationLoop: while (true) {
        if (totalCpuUnits > MAX_TOTAL_CPU_UNITS) {
            status = { type: "abort", message: "Simulation terminated: Total CPU complexity exceeded safety limit." };
            break;
        }
        if (countTimeSteps > MAX_TOTAL_TIME_STEPS) {
            status = { type: "abort", message: "Simulation terminated: Exceeded maximum time steps limit." };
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
                    message: `Target not reached within maxTimeSeconds = ${simulationMaxTime} s: ${what} is ${(criticalK - 273.15).toFixed(1)}°C, target ${targetValue}°C. Increase maxTimeSeconds or heating power.`
                };
            } else if (!isCoolingFinished && (step <= 1 || (!reachedTarget && targetType !== "time"))) {
                status = {
                    type: "error",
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
        const stepIsBdf2 = useBdf2Scheme && smoothHistorySteps >= 1 && stepRatio > 0 && stepRatio < BDF2_MAX_STEP_RATIO;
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
                                q_rad = bc.radFactorTopBase * fH * (bc.T_top_K_4 - currentTempK_4) + lossTop * (bc.ambientTemperatureK_4 - currentTempK_4);
                                dq_rad = -4 * (bc.radFactorTopBase * fH + lossTop) * currentTempK_3;
                            } else {
                                q_conv = bc.precalcConvBotH[j] * (bc.precalcConvBotAir[j] - currentTempK);
                                dq_conv = -bc.precalcConvBotH[j];
                                const lossBot = bc.radLossBot[j];
                                q_rad = bc.radFactorBotBase * fH * (bc.T_bot_K_4 - currentTempK_4) + lossBot * (bc.ambientTemperatureK_4 - currentTempK_4);
                                dq_rad = -4 * (bc.radFactorBotBase * fH + lossBot) * currentTempK_3;
                            }
                        } else {
                            q_conv = hCooling * (bc.ambientTemperatureK - currentTempK);
                            dq_conv = -hCooling;
                            q_rad = bc.radFactorAmbient * (bc.ambientTemperatureK_4 - currentTempK_4);
                            dq_rad = -4 * bc.radFactorAmbient * currentTempK_3;
                        }
                        centerCoeff -= (dtStep * idxInvDxH) * (dq_conv + dq_rad);
                        rhsVec[idxRow] += (dtStep * idxInvDxH) * ((q_conv + q_rad) - (dq_conv + dq_rad) * currentTempK);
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
            const useChord = iter > 0 && luValidForStep;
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
                        message: `Numerical instability: Non-finite temperature detected at node ${k}, step ${step}, iteration ${iter}.`
                    };
                    break mainSimulationLoop;
                }
                const diffSigned = newTemp - buffers[newIdx][k];
                const diffAbs = Math.abs(diffSigned);
                if (!Number.isFinite(diffAbs)) {
                    status = {
                        type: "error",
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
            // остаток итераций неразличим в оценке ошибки
            if (picardRemainingErrK < ERROR_RESOLUTION_K) {
                nonlinearConverged = true;
                break;
            }
            if (useChord) {
                // Хорда (старое разложение) сходится медленно или не сходится: обновить разложение,
                // если оставшиеся итерации хорды обошлись бы дороже одного разложения
                const chordItersLeft = rho < 1 ? Math.log(ERROR_RESOLUTION_K / picardRemainingErrK) / Math.log(rho) : Infinity;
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
                    message: `Simulation killed: Matrix loop lockdown. Step CPU complexity (${currentStepCpuUnits}) exceeded limit on step #${step}.`
                };
                break;
            }
            if (countConsecutiveRejectedSteps > MAX_CONSECUTIVE_REJECTIONS) {
                status = {
                    type: "abort",
                    message: `Simulation aborted on the fly: High numerical friction and consecutive step rejections (${countConsecutiveRejectedSteps} times).`
                };
                break;
            }
            dt *= DT_FAILURE_SHRINK;
            if (dt < MIN_TIME_STEP_S) {
                status = { type: "error", message: `Time step reached critical minimum limit (${currentPhase}).` };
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
                sp.half1 = probeSnapshot(buffers[newIdx], matrixLU, residualOut.value, picardRemainingErrK);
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
            const half2 = probeSnapshot(buffers[newIdx], matrixLU, residualOut.value, picardRemainingErrK);
            buffers[curIdx].set(sp.start);
            probeTimeOffset = 0;
            const tol = cfg.timeToleranceK;
            // Проба с ошибкой больше допуска — старт пересчитывается с меньшим шагом. Меньшую ошибку
            // принимаем как есть: увеличить первый шаг стоило бы ещё трёх решений, а после пробы
            // регулятор и так растит шаг (до BDF2_MAX_STEP_RATIO за шаг)
            // превышение меньше разрешения оценки ошибки неразличимо — проба принимается
            if (err - tol > ERROR_RESOLUTION_K) {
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
            // Перескок порога больше разрешения — шаг пересчитывается короче (линейно до порога), пока
            // перескок не станет неразличимым. Каждый пересчёт короче предыдущего: maxOld < порог < maxObserved
            if (stopAtMaxTemperature && maxObservedT - decompTempK > ERROR_RESOLUTION_K && maxOldT < decompTempK) {
                const nextDt = dt * (decompTempK - maxOldT) / deltaTOverheat;
                if (nextDt >= MIN_TIME_STEP_S) {
                    countRejectedSteps++;
                    dt = nextDt;
                    continue;
                }
            }
            status = { type: "warn", message: `Degradation! Temperature > ${material.decompositionTemp}°C.` };
            if (stopAtMaxTemperature) {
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
        let currentStepCriticalValue = buffers[newIdx][idxTop];
        if (currentPhase === "heating" && targetK != null && targetType !== "time") {
            let criticalNodeIdx = 0;
            let isReached = false;
            let criticalOldK = NaN, criticalNewK = NaN;
            if (targetType === "minTemperature") {
                const minValK = minAcrossThicknessK(buffers[newIdx], gridX.x, Nx, strideX);
                criticalOldK = minAcrossThicknessK(buffers[curIdx], gridX.x, Nx, strideX);
                criticalNewK = minValK;
                currentStepCriticalValue = minValK;
                isReached = minValK >= targetK;
            } else if (targetType === "surfaceTemperature") {
                const topK = buffers[newIdx][idxTop];
                const botK = buffers[newIdx][idxBot];
                const maxSurfaceK = topK > botK ? topK : botK;
                criticalNodeIdx = topK >= botK ? idxTop : idxBot;
                criticalOldK = buffers[curIdx][criticalNodeIdx];
                criticalNewK = maxSurfaceK;
                currentStepCriticalValue = maxSurfaceK;
                isReached = maxSurfaceK >= targetK;
            }
            if (isReached) {
                const oldNodeT = criticalOldK;
                const deltaTTarget = criticalNewK - oldNodeT;
                if (deltaTTarget > 1e-9 && oldNodeT < targetK && !targetStepRedone) {
                    // шаг пересчитывается точно до момента цели: интерполяция между слоями добавляет
                    // свою ошибку, которую шаг по времени не контролирует
                    const alpha = clamp((targetK - oldNodeT) / deltaTTarget, 0.0, 1.0);
                    // промах по цели различим в результате (больше разрешения) — пересчёт
                    if (criticalNewK - targetK > ERROR_RESOLUTION_K) {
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
                    targetStepInfo = {
                        alpha, fullDt: dt, fullT: Float64Array.from(currBuf),
                        rateKps: deltaTTarget / dt,
                        criticalIdx: targetType === "minTemperature" ? -1 : criticalNodeIdx
                    };
                    dt *= alpha;
                    for (let k = 0; k < size2D; k++) {
                        currBuf[k] = prevBuf[k] + alpha * (currBuf[k] - prevBuf[k]);
                    }
                    currentStepCriticalValue = targetK;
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
        if (currentPhase === "heating") time += dt;
        else coolingTimeElapsed += dt;
        logHistoryGlobal(time + coolingTimeElapsed, forceStop, buffers[newIdx]);
        // --- Рост области по ширине (только когда 1D-столбцы догнали 2D) ---
        if (planY) {
            reservoirPendingDt += dt;
            reservoirStepCount++;
            if (reservoirStepCount % RESERVOIR_STRIDE === 0 || forceStop) {
                flushReservoir();
                growDomainIfNeeded(buffers[newIdx]);
            }
        }
        // --- Отчет о прогрессе в UI ---
        if (onProgress) {
            let currentPercent;
            if (currentPhase === "heating") {
                let heatingProgressFraction = 0;
                if (targetType === "time" && targetValue > 0) {
                    heatingProgressFraction = time * invTargetValueTime;
                } else if ((targetType === "minTemperature" || targetType === "surfaceTemperature") && targetValue > initT) {
                    const maxCurrentC = maxObservedT - 273.15;
                    const minCurrentC = currentStepCriticalValue - 273.15;
                    const surfaceFraction = clamp((maxCurrentC - initT) / (targetValue - initT), 0.0, 1.0);
                    const coreFraction = clamp((minCurrentC - initT) / totalRangeHeating, 0.0, 1.0);
                    if (targetType === "minTemperature") {
                        heatingProgressFraction = (surfaceFraction * (1.0 - coreFraction)) + (coreFraction * coreFraction);
                    } else {
                        heatingProgressFraction = surfaceFraction;
                    }
                } else if (maxTimeSeconds > 0) {
                    heatingProgressFraction = time * invMaxTimeSeconds;
                }
                currentPercent = Math.floor(clamp(heatingProgressFraction, 0, 1.0) * maxHeatingPercent);
            } else {
                const coolingProgressFraction = totalCoolingTime > 0 ? clamp(coolingTimeElapsed * invTotalCoolingTime, 0, 1.0) : 1.0;
                currentPercent = Math.floor(maxHeatingPercent + (coolingProgressFraction * coolingWeightRange));
            }
            const nowMs = performance.now();
            if (currentPercent >= lastReportedPercent + PROGRESS_REPORT_STEP_PERCENT || (currentPercent === 100 && lastReportedPercent < 100)) {
                const accuracyMetrics = buildAccuracyMetrics(cfg.mode, maxLinearResidual, maxPicardConvergenceErrorC, gridErrorResult());
                const shouldAbort = onProgress(currentPercent, {
                    calculationTimeMs: nowMs - calculationStart,
                    cpuWorkloadUnits: totalCpuUnits,
                    accuracy: accuracyMetrics,
                    iterations: {
                        totalTimeSteps: countTimeSteps,
                        heatingTimeSteps: heatingTimeSteps || countTimeSteps,
                        rejectedTimeSteps: countRejectedSteps,
                        totalGridPointsProcessed: totalCpuUnits,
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
        let stepTimeTol = cfg.timeToleranceK;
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
                stepTimeTol = Math.min(cfg.timeToleranceK, cfg.timeToleranceK * share * Math.exp(lambda * remain));
            }
        }
        // Локальная ошибка ∝ dt² у Эйлера и ∝ dt³ у BDF2
        const dtAccuracy = (currentStepTimeErr > 0)
            ? dt * (stepIsBdf2 ? Math.cbrt(stepTimeTol / currentStepTimeErr) : Math.sqrt(stepTimeTol / currentStepTimeErr))
            : dt * DT_MAX_GROWTH_FACTOR;
        // Отдельных «физических» ограничений шага нет: попадание в цель и порог разложения
        // решаются точным пересчётом шага до события, ошибку по времени держит регулятор
        const maxGrowthAllowed = residualOut.value > 1e-11
            ? 1.0
            // после удвоения на старте фазы шаг задаёт измеренная ошибка полушагов; рост — до предела,
            // при котором следующий шаг ещё считается по BDF2
            : (probeStage === 2 ? BDF2_MAX_STEP_RATIO : DT_MAX_GROWTH_FACTOR);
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
    if (planY) flushReservoir();
    if (!heatingProfileC) heatingProfileC = exportFieldC(buffers[finalCurIdx]);
    if (!heatingXCoords) heatingXCoords = Array.from(gridX.x);
    const NxHeating = heatingXCoords.length;
    const pauseProfileC = exportFieldC(buffers[finalCurIdx]);
    if (heatingProfileC.length !== NxHeating * Ny && heatingReservoirC) {
        // Столбцы, вошедшие в 2D во время паузы: профиль конца нагрева — из их 1D-истории
        const full = new Float64Array(NxHeating * Ny);
        for (let i = 0; i < NxHeating; i++) {
            for (let j = 0; j < Ny; j++) {
                full[i * Ny + j] = j < heatingActiveNy
                    ? heatingProfileC[i * heatingActiveNy + j]
                    : heatingReservoirC[activeCandidate[j]][i];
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
    const accuracyMetrics = buildAccuracyMetrics(cfg.mode, maxLinearResidual, maxPicardConvergenceErrorC, gridErrorResult());
    const warnings = [];
    if (domainLimitReached) {
        warnings.push(`Domain reached the width limit of ${MAX_DOMAIN_HALF_WIDTH_MM} mm; lateral heat still affects its edge.`);
    }
    return {
        heatingTimeSeconds: time,
        coolingTimeSeconds: coolingTimeElapsed,
        reachedTarget,
        // Ширина, до которой дошла расчётная область (мм; 0 — режим 1D)
        // Полуширина расчётной области, до которой дошёл рост (мм); 0 — режим 1D
        domainHalfWidthMm: cfg.is1D ? 0 : activeY[activeY.length - 1],
        status: status || { type: "ok" },
        warnings,
        ...(storeHistory && { history }),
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
                totalPicardIterations,
                totalGridPointsProcessed: totalCpuUnits
            }
        }
    };
}