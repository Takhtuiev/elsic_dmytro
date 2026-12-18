import { createProfileContext } from "./optimizer.js";
import { SCAN_POINTS, GOLDEN_RATIO as GOLDEN, periodicScanBudget } from "./optimizer.config.js";

// ============================================================================
// ПОИСК ЭКСТРЕМУМОВ ПО ОДНОМУ ПЕРИОДИЧЕСКОМУ ПАРАМЕТРУ (сдвиг фазы регулятора)
//
// Функция одной переменной, гладкая и периодическая: байесовский поиск здесь избыточен. Грубый обход
// периода (SCAN_POINTS точек) показывает, где лежат максимум и минимум; вокруг лучшей точки каждого —
// вилка ± шаг обхода, и золотое сечение сужает её до шага параметра (его разрешения). Расчёты обхода
// общие для всех экстремумов; одинаковые значения параметра не пересчитываются.
// ============================================================================

const setByPath = (obj, path, value) => {
    const parts = path.split(".");
    let curr = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        const existing = curr[parts[i]];
        curr[parts[i]] = Array.isArray(existing) ? [...existing] : (existing && typeof existing === "object" ? { ...existing } : {});
        curr = curr[parts[i]];
    }
    curr[parts[parts.length - 1]] = value;
};

export async function scanPeriodicExtremes(baseParams, simulateFn, { task, shouldStop = () => false, onProgress, onStructuredLog } = {}) {
    const [key, param] = Object.entries(task.parameters)[0];
    const lo = param.min, period = param.max - param.min;
    const resolution = Number.isFinite(param.step) && param.step > 0 ? param.step : period * 1e-4;
    const extremes = task.extremes || [task.goal];
    const totalIterations = periodicScanBudget(period, resolution, extremes.length);
    const wrap = (x) => lo + ((((x - lo) % period) + period) % period);
    const roundToStep = (x) => Number((Math.round(x / resolution) * resolution).toFixed(6));

    const prepare = (x) => {
        const simulation = { ...(baseParams.simulation || {}) };
        for (const [k, v] of Object.entries(task.simOverrides || {})) {
            const isPlain = v && typeof v === "object" && !Array.isArray(v);
            simulation[k] = isPlain ? { ...(simulation[k] || {}), ...v } : v;
        }
        const params = { ...baseParams, simulation };
        setByPath(params, param.path, x);
        return params;
    };

    const evaluated = new Map(); // значение параметра → { value, step, summary, technicalMetrics }
    let step = 0;
    const bestStep = { max: null, min: null };
    const evaluate = async (rawX, stepMode) => {
        const x = roundToStep(wrap(rawX));
        const k = x.toFixed(6);
        if (evaluated.has(k)) return evaluated.get(k);
        step++;
        const candidateParams = { [key]: x };
        const res = simulateFn({
            ...prepare(x),
            onProgress: (percent, technicalMetrics) => {
                onProgress?.(percent, step, totalIterations, { status: "RUNNING", percent, currentStepVisual: step, candidateParams, technicalMetrics, bestStepNumber: bestStep.max });
            }
        });
        const ok = res?.status?.type === "ok" || (res?.temperatureProfile && res?.status?.type !== "error");
        const summary = ok ? task.evaluateResult(res, prepare(x), createProfileContext(res)) : null;
        const value = summary?.objective?.value;
        const entry = { x, value: Number.isFinite(value) ? value : NaN, step, summary, technicalMetrics: res?.technicalMetrics || null };
        evaluated.set(k, entry);
        onStructuredLog?.(stepMode, ok ? "Simulation completed" : (res?.status?.message || "Simulation failed"), {
            status: ok ? "SUCCESS" : "ERROR",
            percent: 100,
            candidateParams,
            technicalMetrics: entry.technicalMetrics,
            currentStepVisual: step,
            bestStepNumber: null,
            evaluationSummary: summary,
            message: ok ? null : res?.status?.message || null
        });
        // уступить очередь сообщений (команда остановки)
        await new Promise((r) => setTimeout(r, 0));
        return entry;
    };
    const valid = (e) => Number.isFinite(e.value);

    // 1. Обход периода
    const h = period / SCAN_POINTS;
    const scan = [];
    for (let i = 0; i < SCAN_POINTS && !shouldStop(); i++) scan.push(await evaluate(lo + i * h, "SCAN"));
    if (!scan.some(valid)) throw new Error("No successful simulation in the phase scan.");

    // 2. Золотое сечение вокруг лучшей точки обхода для каждого экстремума
    const found = {};
    for (const goal of extremes) {
        const sign = goal === "max" ? 1 : -1;
        const better = (a, b) => (valid(a) && (!valid(b) || sign * a.value > sign * b.value) ? a : b);
        let best = scan.reduce((a, e) => better(e, a));
        let a = best.x - h, b = best.x + h;
        let c = b - GOLDEN * (b - a), d = a + GOLDEN * (b - a);
        let fc = await evaluate(c, goal.toUpperCase()), fd = await evaluate(d, goal.toUpperCase());
        while (b - a > resolution && !shouldStop()) {
            if (sign * fc.value > sign * fd.value || !valid(fd)) {
                b = d; d = c; fd = fc; c = b - GOLDEN * (b - a); fc = await evaluate(c, goal.toUpperCase());
            } else {
                a = c; c = d; fc = fd; d = a + GOLDEN * (b - a); fd = await evaluate(d, goal.toUpperCase());
            }
        }
        for (const e of [fc, fd]) best = better(e, best);
        found[goal] = best;
        bestStep[goal] = best.step;
    }

    const main = found[task.goal] || found[extremes[0]];
    return {
        optimalLimits: { [key]: main.x },
        extremes: extremes.map((goal) => ({
            goal,
            candidateParams: { [key]: found[goal].x },
            value: found[goal].value,
            step: found[goal].step,
            evaluationSummary: found[goal].summary,
            technicalMetrics: found[goal].technicalMetrics
        })),
        metrics: {
            searchStepsMade: step,
            bestStepNumber: main.step,
            achievedValue: main.value,
            appliedObjective: task.goal,
            constraints: main.summary?.constraints || [],
            technicalMetrics: main.technicalMetrics || {}
        }
    };
}
