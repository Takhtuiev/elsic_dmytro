import { ERROR_RESOLUTION_K } from "../simulation/heating2DModel";

// ============================================================================
// ЗАДАЧИ ОПТИМИЗАЦИИ
//
// Каждая задача описывается целиком в одном месте:
//   params   — что подбираем: путь в параметрах симуляции, единица и диапазон min / max / step;
//              каждое из трёх — число или функция (baseParams) → число, если зависит от листа
//              или машины; step не задан — параметр непрерывный;
//              periods — если результат зависит от параметра периодически: периоды (массив или
//              функция (baseParams) → массив); несколько — вклады разных периодов складываются;
//   metrics  — что измеряем: label (подпись в интерфейсе), read(res, ctx) → число, единица;
//              resolution — разница меньше неё несущественна (порог значимого улучшения
//              цели и точность показа значения); число или функция (res, ctx) → число,
//              если порог зависит от результата (тогда значение показывается без округления);
//              предел max / min — СТРОГИЙ: 0.502 при max 0.5 уже нарушение;
//              limitTolerance — разрешённый выход за предел (по умолчанию 0, т.е. строго);
//              growsOnly — метрика только накапливается (прогон, ушедший далеко за предел,
//              можно оборвать);
//   minimize / maximize — какая метрика цель; остальные метрики с пределом — ограничения;
//   simulation — что подставить в параметры симуляции на время оптимизации (вложенные
//              объекты дополняются: cooling: { timeSeconds: 0 } меняет только длину паузы);
//   when(baseParams) — задача доступна только при этом условии;
//   extends — взять другую задачу за основу и изменить только указанное.
// ============================================================================

// Потолок обрыва прогона = предел накапливаемой метрики × этот множитель
const ABORT_CEILING_FACTOR = 3;

// ----------------------------------------------------------------------------
// Диапазоны, которые зависят от модели и машины
// ----------------------------------------------------------------------------

function getHeaterPids(baseParams) {
    const heaters = baseParams?.machine?.heaters;
    if (!Array.isArray(heaters) || heaters.length < 2) return [];
    const top = heaters[0]?.pid || null;
    const bot = (top || heaters[1]?.pid) ? { ...(top || {}), ...(heaters[1]?.pid || {}) } : null;
    return [top, bot].filter(p => p && Number.isFinite(p.periodSeconds) && p.periodSeconds > 0);
}
export function machineHasPid(baseParams) {
    return getHeaterPids(baseParams).length > 0;
}
// Сдвиг фазы повторяется с периодом НОК периодов верхнего и нижнего ТЭНа (Line 2: НОК(84, 54) = 756 с)
export function getPidPhaseRangeSeconds(baseParams, fallback = 245.0, maxCycles = 20) {
    const periods = getHeaterPids(baseParams).map(p => p.periodSeconds);
    if (periods.length === 0) return fallback;
    const toTenths = (v) => Math.max(1, Math.round(v * 10));
    const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
    let lcm = toTenths(periods[0]);
    for (const p of periods.slice(1)) {
        const t = toTenths(p);
        lcm = (lcm / gcd(lcm, t)) * t;
    }
    // Несоизмеримые периоды дают огромный НОК — ограничиваем разумным числом циклов
    return Math.min(lcm / 10, Math.max(...periods) * maxCycles);
}

// ============================================================================
// ЗАДАЧА: сетка — минимум нагрузки при допустимой ошибке
// ============================================================================
export const GRID_LOAD_TASK = defineTask({
    id: "grid_load",
    label: "Grid: minimum load",

    params: {
        gridErrorXK: {
            label: "Grid error X",
            path: "simulation.accuracyMode.gridErrorXK",
            // Допустимая ошибка сетки по толщине: число узлов по толщине модель подбирает сама
            // (1D-расчётами оси), поэтому одна и та же цель держится на любой толщине и паузе.
            // Шаг — разрешение оценки ошибки
            unit: "K",
            min: 0.01,
            max: 1,
            step: ERROR_RESOLUTION_K
        },
        gridErrorYK: {
            label: "Grid error Y",
            path: "simulation.accuracyMode.gridErrorYK",
            // Допустимая ошибка сетки по ширине: число интервалов зоны нагрева модель подбирает сама
            // (грубыми 2D-расчётами). Шаг — разрешение оценки ошибки
            unit: "K",
            min: 0.01,
            max: 1,
            step: ERROR_RESOLUTION_K
        },
        timeToleranceK: {
            label: "Time tolerance",
            path: "simulation.accuracyMode.timeToleranceK",
            unit: "K",
            // Допуск ошибки по времени в конце нагрева и в момент гибки (верхняя граница: итоговая
            // ошибка по времени в несколько раз меньше). Шаг по времени модель выбирает сама
            // Нижняя граница: у задачи «минимум ошибки» лучшие точки упирались в прежние 0.1
            min: 0.02,
            max: 5,
            step: 0.01
        }
    },

    metrics: {
        cpuLoad: {
            label: "Load",
            // «Операции» решателя и переноса ошибки: 1 млн ≈ 1,2 мс расчёта (80 млн ≈ 0,1 с)
            read: (res) => res?.technicalMetrics?.cpuWorkloadUnits,
            unit: "ops",
            // Число шагов по времени целое: разница нагрузки, делённая на цену шага, — на сколько шагов
            // различаются точки. Округляем до целого: меньше половины цены шага — тот же набор шагов
            // (разница от итераций Пикара), от половины — точка экономит шаг. Порог «целая цена шага»
            // отбрасывал как раз экономию в один шаг: шаги стоят по-разному, и она выходит чуть меньше средней
            resolution: (res) => {
                const it = res?.technicalMetrics?.iterations;
                return it?.totalTimeSteps > 0 ? 0.5 * res.technicalMetrics.cpuWorkloadUnits / it.totalTimeSteps : NaN;
            },
            max: 200e6,
            growsOnly: true
        },
        errorScore: {
            label: "Error",
            // Оценка сверху без гашения частей: наибольшая по оси и границе зоны гибки сумма модулей
            // частей (сетка по толщине, по ширине, шаг по времени) в одной точке + остаток Пикара.
            // Подписанная сумма модели («итог» в интерфейсе) может быть меньше из-за гашения частей,
            // а оно зависит от сценария и последовательности шагов — оптимизатор находил бы «удачные» точки
            read: (res) => res?.technicalMetrics?.accuracy?.errorBoundC,
            unit: "K",
            // Разрешение оценки ошибки модели: варианты сетки у предела нагрузки отличаются по ошибке
            // на тысячные доли — при 0.005 поиск останавливался, считая такие улучшения несущественными
            resolution: ERROR_RESOLUTION_K,
            // Оценка — ошибка температуры (К) на оси и на границе зоны гибки, близкая к реальной
            // (уравнение переноса ошибки; прежняя завышала в 1.6–2 раза). 0.25 К — точность не хуже,
            // чем давали прежние 0.5
            max: 0.15
        }
    },

    minimize: "cpuLoad"
});

// ============================================================================
// ЗАДАЧА: сетка — минимум ошибки при допустимой нагрузке
// ============================================================================
export const GRID_ERROR_TASK = defineTask({
    extends: GRID_LOAD_TASK,
    id: "grid_error",
    label: "Grid: minimum error",
    minimize: "errorScore"
});

// ============================================================================
// ЗАДАЧА: сдвиг фазы ПИД — максимум температуры поверхности
// ============================================================================
export const PID_MAX_TEMP_TASK = defineTask({
    id: "pid_max_temp",
    label: "PID: maximum surface temperature",
    when: machineHasPid,

    params: {
        pidPhaseOffsetSeconds: {
            label: "PID phase offset",
            path: "machine.pidPhaseOffsetSeconds",
            unit: "s",
            min: 0,
            // последняя фаза — на шаг раньше конца цикла: фаза, равная циклу, — то же, что нулевая
            max: (bp) => getPidPhaseRangeSeconds(bp) - 1,
            // каждый ТЭН колеблется со своим периодом, их действия на лист складываются
            periods: (bp) => getHeaterPids(bp).map((p) => p.periodSeconds),
            // около экстремума пиковая температура меняется с фазой как парабола: ошибка фазы 0,5 с
            // (половина шага) стоит ~0,001 K — на два порядка меньше погрешности расчёта
            step: 1
        }
    },

    metrics: {
        peakSurfaceTemp: {
            label: "Peak surface T",
            // Максимум температуры горячей поверхности за весь нагрев, а не в его конце: при колебаниях
            // ТЭНов поверхность может к концу нагрева остыть (так же — в разбросе по фазе в результатах)
            read: (res) => res?.heatingPeakTemperature?.valueC,
            unit: "°C",
            // различимое улучшение — не меньше численной погрешности самого расчёта (оценка сверху
            // модели в этой точке): разница меньше неё — на уровне шума расчёта
            resolution: (res) => res?.technicalMetrics?.accuracy?.errorBoundC ?? 0.0005,
            displayResolution: 0.01
        }
    },

    maximize: "peakSurfaceTemp"
});

// ============================================================================
// ЗАДАЧА: сдвиг фазы ПИД — минимум пиковой температуры поверхности
// ============================================================================
export const PID_MIN_TEMP_TASK = defineTask({
    extends: PID_MAX_TEMP_TASK,
    id: "pid_min_temp",
    label: "PID: minimum peak surface temperature",
    minimize: "peakSurfaceTemp"
});

// ============================================================================
// ЗАДАЧИ С НЕСКОЛЬКИМИ ЦЕЛЯМИ — одни параметры, несколько целей (goals: метрика и направление)
// Расчёты общие: каждый оценивается по всем метрикам и становится наблюдением всех целей; у каждой
// цели свой байесовский поиск, шаг получает цель, обещающая больше различимых улучшений (optimization.worker.js)
// ============================================================================
export const PID_RANGE_TASK = defineTask({
    extends: PID_MAX_TEMP_TASK,
    id: "pid_temp_range",
    label: "PID: max & min surface temperature",
    goals: [
        { metric: "peakSurfaceTemp", goal: "max", label: "max T" },
        { metric: "peakSurfaceTemp", goal: "min", label: "min T" }
    ]
});

export const PID_TEMP_TIME_TASK = defineTask({
    extends: PID_MAX_TEMP_TASK,
    id: "pid_temp_time_range",
    label: "PID: max & min surface temperature and heating time",
    metrics: {
        ...PID_MAX_TEMP_TASK.definition.metrics,
        heatingTime: {
            label: "Heating time",
            read: (res) => res?.heatingTimeSeconds,
            unit: "s",
            // различимое улучшение — не меньше погрешности времени нагрева самого расчёта
            resolution: (res) => res?.technicalMetrics?.accuracy?.heatingTimeErrorS ?? NaN,
            displayResolution: 0.1
        }
    },
    goals: [
        { metric: "peakSurfaceTemp", goal: "max", label: "max T" },
        { metric: "peakSurfaceTemp", goal: "min", label: "min T" },
        { metric: "heatingTime", goal: "max", label: "max t" },
        { metric: "heatingTime", goal: "min", label: "min t" }
    ]
});

// ============================================================================
// РЕЕСТР ЗАДАЧ
// ============================================================================
export const OPTIMIZER_TASKS = Object.fromEntries(
    [GRID_LOAD_TASK, GRID_ERROR_TASK, PID_MAX_TEMP_TASK, PID_MIN_TEMP_TASK, PID_RANGE_TASK, PID_TEMP_TIME_TASK].map(t => [t.id, t])
);

export const DEFAULT_TASK_ID = GRID_LOAD_TASK.id;

// Задачи, доступные для текущих параметров (для списка задач в интерфейсе)
export function getApplicableTasks(baseParams) {
    return Object.values(OPTIMIZER_TASKS).filter(t => typeof t.isApplicable !== "function" || t.isApplicable(baseParams));
}

// Задача с вычисленными для текущих параметров диапазонами (min выровнен по шагу)
export function resolveOptimizerTask(
    taskId = DEFAULT_TASK_ID,
    baseParams = {},
    paramOverrides = null,
    settingsOverrides = null
) {
    const task = OPTIMIZER_TASKS[taskId];
    if (!task) {
        throw new Error(`Неизвестная задача оптимизации: ${taskId}`);
    }
    return resolveTaskObject(task, baseParams, paramOverrides, settingsOverrides);
}

function resolveTaskObject(task, baseParams, paramOverrides, settingsOverrides) {

    const resolvedParameters = {};
    for (const [key, override] of Object.entries(paramOverrides || task.parameters)) {
        const template = task.parameters[key] || {};
        // Поле — число или функция от параметров листа и машины
        const field = (name) => {
            const v = override[name] ?? template[name];
            return typeof v === "function" ? v(baseParams) : v;
        };
        const min = field("min");
        const max = field("max");
        const step = field("step");
        const hasStep = Number.isFinite(step) && step > 0;
        const periods = [...new Set((field("periods") || []).filter((p) => Number.isFinite(p) && p > 0))];
        resolvedParameters[key] = {
            label: template.label || key,
            unit: template.unit,
            path: template.path || override.path,
            min: hasStep && Number.isFinite(min) ? alignToStep(min, step) : min,
            max,
            ...(hasStep ? { step } : {}),
            ...(periods.length ? { periods } : {})
        };
    }

    const resolved = {
        ...task,
        parameters: resolvedParameters,
        settings: { ...task.settings, ...(settingsOverrides || {}) }
    };
    const { initPoints, totalIterations } = getAdaptiveOptimizerBudget(resolved);
    // у задачи с несколькими целями бюджет — на каждую цель; каждая цель — своя задача (подзадача)
    const goalCount = resolved.goals ? resolved.goals.length : 1;
    resolved.budget = { initPoints, iterations: totalIterations / goalCount };
    if (resolved.goals) {
        resolved.goals = resolved.goals.map((g) => ({ ...g, task: resolveTaskObject(g.task, baseParams, paramOverrides, settingsOverrides) }));
    }
    return resolved;
}

/**
 * @typedef {Object} OptimizerSettings
 * @property {number|null} [totalBudgetIterations] Шагов на один запуск (по умолчанию — по размерности задачи)
 * @property {number|null} [randomInitPoints] Стартовых точек (по умолчанию — по размерности задачи)
 */

/**
 * Бюджет запуска: всего шагов и сколько из них стартовых. Его получает оптимизатор
 * (task.budget) и показывает интерфейс — считается только здесь.
 * Стартовых точек — по размерности задачи; маленький бюджет может их только уменьшить.
 * @param {{ parameters?: Object, settings?: OptimizerSettings }} task
 * @returns {{ initPoints: number, totalIterations: number }}
 */
export function getAdaptiveOptimizerBudget(task) {
    const numParams = Math.max(1, Object.keys(task?.parameters || {}).length);
    /** @type {OptimizerSettings} */
    const settings = task?.settings || {};
    const hasBudget = Number.isFinite(settings.totalBudgetIterations);
    const totalIterations = hasBudget
        ? Math.max(1, Math.floor(settings.totalBudgetIterations))
        : Math.max(80, numParams * 35 + 20);
    const initCap = hasBudget
        ? Math.max(6, Math.min(16, Math.floor(settings.totalBudgetIterations * 0.25)))
        : 16;
    const initPointsOne = Math.min(totalIterations, Number.isFinite(settings.randomInitPoints)
        ? Math.max(1, Math.floor(settings.randomInitPoints))
        : Math.min(initCap, Math.max(6, numParams * 4)));
    // Несколько целей: бюджет — на каждую цель; стартовые точки — общие (их считает первая цель)
    const count = Array.isArray(task?.goals) ? task.goals.length : 1;
    return { initPoints: initPointsOne, totalIterations: totalIterations * count };
}

// ============================================================================
// СБОРКА ЗАДАЧИ ИЗ ОПИСАНИЯ
// ============================================================================
function alignToStep(value, step) {
    const str = step.toString();
    const prec = str.includes("e-")
        ? Math.min(8, Number(str.split("e-")[1]))
        : (str.includes(".") ? Math.min(6, str.length - str.indexOf(".") - 1) : 0);
    return Number((Math.ceil((value - 1e-12) / step) * step || 0).toFixed(prec));
}

// Допуск, зависящий от результата (функция), для показа не годится: значение показывается как есть
function resolutionForDisplay(metric) {
    if (Number.isFinite(metric.displayResolution)) return metric.displayResolution;
    return typeof metric.resolution === "function" ? undefined : metric.resolution;
}

function defineTask(input) {
    const parent = { ...(input.extends?.definition || {}) };
    // Несколько целей: цель задачи — первая из них (подписи, столбцы, сводка); каждая цель — своя задача
    // с теми же параметрами, метриками и подстановками
    if (Array.isArray(input.goals) && input.goals.length > 0) {
        const first = input.goals[0];
        input = { ...input, maximize: undefined, minimize: undefined, [first.goal === "max" ? "maximize" : "minimize"]: first.metric };
        if (input.maximize === undefined) delete input.maximize;
        if (input.minimize === undefined) delete input.minimize;
    }
    // Новая цель заменяет унаследованную целиком (minimize ↔ maximize)
    if ("minimize" in input || "maximize" in input) {
        delete parent.minimize;
        delete parent.maximize;
    }
    const def = { ...parent, ...input };
    delete def.extends;

    const goal = def.maximize ? "max" : "min";
    const goalMetric = def.maximize || def.minimize;
    const metrics = def.metrics || {};
    if (!metrics[goalMetric]) {
        throw new Error(`Задача ${def.id}: цель «${goalMetric}» не описана в metrics`);
    }
    const hasLimit = (m) => Number.isFinite(m.max) || Number.isFinite(m.min);
    const limitOf = (name) => ({ name, min: metrics[name].min, max: metrics[name].max });
    const constraintNames = Object.keys(metrics).filter(name => name !== goalMetric && hasLimit(metrics[name]));

    const readMetric = (name, res, ctx) => {
        const v = metrics[name].read(res, ctx);
        return Number.isFinite(v) ? v : NaN;
    };

    // Прерывание: накапливаемая метрика с верхним пределом
    const abortName = Object.keys(metrics).find(name => metrics[name].growsOnly && Number.isFinite(metrics[name].max));
    const earlyAbort = abortName
        ? {
            metric: (_percent, technicalMetrics) => {
                const v = metrics[abortName].read({ technicalMetrics }, null);
                return Number.isFinite(v) ? v : 0;
            },
            ceiling: metrics[abortName].max * ABORT_CEILING_FACTOR,
            monotonic: true
        }
        : undefined;

    return {
        definition: def,
        id: def.id,
        label: def.label,
        goal,
        unit: metrics[goalMetric].unit || "",
        isApplicable: typeof def.when === "function" ? def.when : undefined,
        // задачи, решаемые подряд за один запуск (каждая — своим байесовским поиском)
        // цели (задача с несколькими целями): метрика, направление, подпись и своя задача
        goals: Array.isArray(def.goals) && def.goals.length > 0
            ? def.goals.map((g, i) => {
                const { goals: _g, maximize: _mx, minimize: _mn, ...rest } = def;
                return {
                    metric: g.metric,
                    goal: g.goal,
                    label: g.label || `${g.goal} ${metrics[g.metric]?.label || g.metric}`,
                    task: defineTask({ ...rest, id: `${def.id}#${i}`, label: `${def.label} — ${g.label || g.goal}`, [g.goal === "max" ? "maximize" : "minimize"]: g.metric })
                };
            })
            : null,
        settings: { objectiveTransform: "auto", ...(def.settings || {}) },
        simOverrides: { ...(def.simulation || {}) },
        parameters: Object.fromEntries(
            Object.entries(def.params || {}).map(([key, p]) => [key, { label: key, ...p }])
        ),
        // Подписи и единицы метрик для интерфейса
        metricsInfo: Object.fromEntries(
            Object.entries(metrics).map(([name, m]) => [name, { label: m.label || name, unit: m.unit || "", resolution: resolutionForDisplay(m), min: m.min, max: m.max }])
        ),
        // Описание цели и пределов для интерфейса (до первого результата)
        spec: {
            objective: { name: goalMetric, unit: metrics[goalMetric].unit },
            constraints: [goalMetric, ...constraintNames].filter(n => hasLimit(metrics[n])).map(limitOf)
        },
        earlyAbort,
        evaluateResult: (res, _baseParams, ctx) => {
            const g = metrics[goalMetric];
            return {
                objective: {
                    name: goalMetric,
                    value: readMetric(goalMetric, res, ctx),
                    goal,
                    unit: g.unit,
                    min: g.min,
                    max: g.max,
                    // Предел цели строгий, как и у ограничений; tolerance — только различимое улучшение
                    limitTolerance: g.limitTolerance ?? 0,
                    tolerance: typeof g.resolution === "function" ? g.resolution(res, ctx) : g.resolution
                },
                constraints: constraintNames.map(name => ({
                    name,
                    value: readMetric(name, res, ctx),
                    min: metrics[name].min,
                    max: metrics[name].max,
                    // Предел строгий, если явно не разрешён выход за него
                    tolerance: metrics[name].limitTolerance ?? 0,
                    // Разрешение метрики — нижняя граница её шума в модели оптимизатора
                    resolution: typeof metrics[name].resolution === "function"
                        ? metrics[name].resolution(res, ctx)
                        : metrics[name].resolution
                }))
            };
        }
    };
}
