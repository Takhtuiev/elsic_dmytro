/* eslint-disable no-restricted-globals */
import { optimizeForMaxSpeed } from "./optimizer.js";
import { simulate2DHeating } from "../simulation/heating2DModel.js";
import { resolveOptimizerTask, DEFAULT_TASK_ID } from "./optimizer.config.js";

// Не чаще одного обновления прогресса в UI за этот интервал (мс)
const UI_TICK_INTERVAL_MS = 50;

const getTimestamp = () => new Date().toLocaleTimeString("uk-UA", { hour12: false });

// Состояние предыдущего запуска: «Продолжить» обязано работать с теми же
// исходными данными и той же задачей, на которых обучена модель
let lastRun = null; // { resumeState, baseParams, taskId, paramOverrides }
let stopRequested = false;
let isRunning = false;

const postLog = (stepMode, text, snapshot) => {
    self.postMessage({
        status: "log_step",
        logEntry: {
            stepMode: stepMode || "BAYES",
            type: { SUCCESS: "info", WARN: "warning", ABORT: "abort", ERROR: "error" }[snapshot.status] || "info",
            text: text || "Simulation completed",
            timestamp: getTimestamp(),
            candidateParams: snapshot.candidateParams,
            technicalMetrics: snapshot.technicalMetrics,
            currentStepVisual: snapshot.currentStepVisual,
            bestStepNumber: snapshot.bestStepNumber,
            message: snapshot.message,
            evaluationSummary: snapshot.evaluationSummary || null,
            isFinalReportMarker: Boolean(snapshot.isFinalReportMarker),
            // составная задача: результат каждой задачи последовательности
            extremes: snapshot.extremes || null,
            // составная задача: цель, которую ищет этот шаг ("max" / "min")
            goal: snapshot.goal || null,
            finalMetricsCache: snapshot.finalMetricsCache || null
        }
    });
};

// Составная задача: цели (задачи последовательности) ищутся поочерёдно тем же байесовским поиском,
// по шагу на цель. Наблюдения, модель, счётчик шагов — общие: каждая цель видит все точки обеих.
// У каждой цели свои лучшая точка, области поиска и счётчики сходимости; сошедшаяся цель выбывает.
// Стартовые точки — общие, их считает первая цель
const GOAL_STATE_KEYS = [
    "goalDirection", "leaderConverged", "searchRegions", "convergence",
    "gBestMetrics", "gBestPhysical", "gBestLoad", "gBestConstraints",
    "lastSignificantBestLoad", "significantBestStep", "lastEvaluatedBestStepNumber",
    "fallbackMetrics", "fallbackPhysical", "fallbackLoad", "fallbackConstraints", "fallbackViolation", "fallbackObjective"
];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

// resume — состояние прошлого запуска (кнопка «Continue»): общее состояние, состояния целей и шаги.
// При продолжении первый шаг каждой цели — как обычное «Continue» (перепроверка её оптимума,
// счётчики сходимости заново), дальше — снова поочерёдно
async function runSequence(task, baseParams, paramOverrides, settingsOverrides, simulate, onProgress, resume = null) {
    const steps = resume ? [...resume.steps] : []; // посчитанные шаги: номер, параметры, метрики, сводка
    let current = null; // { goal, index }
    const onStructuredLog = (stepMode, text, snapshot) => {
        if (snapshot.candidateParams && Number.isFinite(snapshot.currentStepVisual) && !snapshot.isFinalReportMarker) {
            steps.push({ step: snapshot.currentStepVisual, status: snapshot.status, params: snapshot.candidateParams, technicalMetrics: snapshot.technicalMetrics, summary: snapshot.evaluationSummary });
        }
        postLog(stepMode, text, { ...snapshot, goal: current?.goal });
    };
    // расчёт завершён (с предупреждениями модели или без) и все ограничения выполнены
    const feasible = (st) => (st.status === "SUCCESS" || st.status === "WARN") && Number.isFinite(st.summary?.objective?.value)
        && (st.summary.constraints || []).every((c) => c.feasible !== false);
    const bestFor = (goal) => {
        const sign = goal === "max" ? 1 : -1;
        return steps.filter(feasible).reduce((a, st) => (!a || sign * st.summary.objective.value > sign * a.summary.objective.value ? st : a), null);
    };
    const subtasks = task.sequence.map((id) => resolveOptimizerTask(id, baseParams, paramOverrides, settingsOverrides));
    const initPoints = subtasks[0].budget.initPoints;
    const total = (resume ? resume.shared.currentExecutionCount : initPoints) + subtasks.reduce((sum, t) => sum + t.budget.iterations, 0);
    const goals = subtasks.map((sub, index) => ({ sub, index, state: resume?.goals?.[index]?.state || null, own: 0, done: false, result: null, continueTurn: Boolean(resume) }));

    // Состояние цели перед её шагом: общее + своё; лучшая точка — с учётом шагов другой цели
    const stateFor = (g, shared) => {
        const goal = g.sub.goal, sign = goal === "max" ? 1 : -1, none = goal === "max" ? -Infinity : Infinity;
        const own = g.state || {
            goalDirection: goal, leaderConverged: false, searchRegions: undefined, convergence: {},
            gBestMetrics: null, gBestPhysical: null, gBestLoad: none, gBestConstraints: null,
            lastSignificantBestLoad: none, significantBestStep: null, lastEvaluatedBestStepNumber: null,
            fallbackMetrics: null, fallbackPhysical: null, fallbackLoad: none, fallbackConstraints: null, fallbackViolation: Infinity, fallbackObjective: none
        };
        const best = bestFor(goal);
        const better = best && (!own.gBestMetrics || sign * best.summary.objective.value > sign * own.gBestLoad);
        return {
            ...shared,
            ...own,
            // первый шаг цели после «Continue» — как обычное продолжение (перепроверка, счётчики заново)
            restoreConvergence: !g.continueTurn,
            ...(better ? {
                gBestMetrics: best.technicalMetrics,
                gBestPhysical: best.params,
                gBestLoad: best.summary.objective.value,
                gBestConstraints: (best.summary.constraints || []).map((c) => ({ name: c.name, value: c.value ?? null, min: c.min ?? null, max: c.max ?? null, violation: 0, feasible: true })),
                lastEvaluatedBestStepNumber: best.step,
                ...(own.significantBestStep == null ? { lastSignificantBestLoad: best.summary.objective.value, significantBestStep: best.step } : {})
            } : {})
        };
    };
    const step = async (g, shared, iterations) => {
        current = { goal: g.sub.goal, index: g.index };
        const result = await optimizeForMaxSpeed(baseParams, simulate, {
            task: { ...g.sub, budget: { ...g.sub.budget, iterations } },
            resumeState: shared ? stateFor(g, shared) : null,
            shouldStop: () => stopRequested,
            onProgress: (percent, count, _total, snapshot) => onProgress(percent, count, total, { ...snapshot, goal: g.sub.goal, goalIndex: g.index, goalCount: goals.length }),
            onStructuredLog
        });
        g.result = result;
        g.continueTurn = false;
        g.state = pick(result.resumeState, GOAL_STATE_KEYS);
        if (result.metrics?.stoppedEarly) g.done = true;
        return omit(result.resumeState, GOAL_STATE_KEYS);
    };

    // стартовые точки — первая цель (при продолжении они уже есть)
    let shared = resume ? resume.shared : await step(goals[0], null, initPoints);
    goals[0].done = false;
    while (!stopRequested && goals.some((g) => !g.done)) {
        for (const g of goals) {
            if (g.done || stopRequested) continue;
            shared = await step(g, shared, 1);
            g.own++;
            if (g.own >= g.sub.budget.iterations) g.done = true;
        }
    }

    // Итог каждой цели — лучшая допустимая точка среди всех шагов запуска
    const extremes = goals.map((g) => {
        const best = bestFor(g.sub.goal);
        const m = g.result?.metrics || {};
        return best
            ? { goal: g.sub.goal, label: g.sub.label, candidateParams: best.params, value: best.summary.objective.value, step: best.step }
            : { goal: g.sub.goal, label: g.sub.label, candidateParams: g.result?.optimalLimits || null, value: m.achievedValue ?? null, step: m.bestStepNumber ?? null };
    });
    const last = goals[goals.length - 1].result || goals[0].result;
    const steps_ = steps.length ? Math.max(...steps.map((st) => st.step)) : 0;
    return {
        ...last,
        metrics: { ...(last?.metrics || {}), searchStepsMade: steps_ },
        extremes,
        resumeState: { composite: { shared, goals: goals.map((g) => ({ state: g.state })), steps } }
    };
}

async function run(command, data) {
    const isContinue = command === "continue";
    if (isContinue && !lastRun?.resumeState) {
        isRunning = false;
        self.postMessage({ status: "error", error: "Nothing to continue: run the optimization first." });
        return;
    }

    // При продолжении берём исходные данные прошлого запуска, а не текущие из UI
    const baseParams = isContinue ? lastRun.baseParams : data.baseParams;
    const taskId = isContinue ? lastRun.taskId : (data.options?.taskId || DEFAULT_TASK_ID);
    const paramOverrides = isContinue ? lastRun.paramOverrides : (data.options?.paramOverrides || null);
    const resumeState = isContinue ? lastRun.resumeState : null;

    const task = resolveOptimizerTask(taskId, baseParams, paramOverrides, data.options?.settingsOverrides || null);
    const workerStartTime = performance.now();

    const simulate = (params) => simulate2DHeating(params);

    // Модель сообщает прогресс каждые 2 % (это нужно оптимизатору для ранних обрывов),
    // а интерфейсу хватает ~20 обновлений в секунду
    let lastTickMs = 0;
    const onProgress = (_percent, _count, totalIterations, snapshot) => {
        const now = performance.now();
        const isRoutineTick = snapshot.status === "RUNNING" && snapshot.percent < 100;
        if (isRoutineTick && now - lastTickMs < UI_TICK_INTERVAL_MS) return;
        lastTickMs = now;
        self.postMessage({
            status: "progress_tick",
            snapshotStatus: snapshot.status,
            percent: snapshot.percent,
            currentExecutionCount: snapshot.currentStepVisual,
            totalIterations,
            currentParams: snapshot.candidateParams,
            technicalMetrics: snapshot.technicalMetrics,
            bestStepNumber: snapshot.bestStepNumber,
            goal: snapshot.goal || null,
            goalIndex: snapshot.goalIndex ?? null,
            goalCount: snapshot.goalCount ?? null
        });
    };

    const result = task.sequence
        ? await runSequence(task, baseParams, paramOverrides, data.options?.settingsOverrides || null, simulate, onProgress, resumeState?.composite || null)
        : await optimizeForMaxSpeed(baseParams, simulate, {
            task,
            resumeState,
            shouldStop: () => stopRequested,
            onProgress,
            onStructuredLog: postLog
        });

    lastRun = { resumeState: result.resumeState, baseParams, taskId, paramOverrides };
    const { resumeState: _omit, ...cleanResult } = result;
    const metrics = cleanResult.metrics || {};
    const bestTm = metrics.technicalMetrics || {};

    const finalMessage = stopRequested
        ? "Optimization stopped by user. Best parameters found so far are selected."
        : task.sequence
            ? "Optimization completed for each goal. Choose which parameters to apply."
            : metrics.isFallbackActivated
            ? "No configuration satisfied all constraints. The least-violating parameters are selected."
            : "Optimization completed. Optimal parameters selected.";

    postLog("FINAL_REPORT", finalMessage, {
        currentStepVisual: metrics.searchStepsMade,
        status: "SUCCESS",
        percent: 100,
        candidateParams: cleanResult.optimalLimits,
        technicalMetrics: { ...bestTm, calculationTimeMs: performance.now() - workerStartTime },
        evaluationSummary: {
            objective: { value: metrics.achievedValue ?? null, goal: metrics.appliedObjective || task.goal || "min", unit: task.unit || "" },
            constraints: metrics.constraints || []
        },
        message: null,
        bestStepNumber: metrics.bestStepNumber ?? null,
        isFinalReportMarker: true,
        extremes: result.extremes || null,
        finalMetricsCache: { ...metrics, unit: task.unit || "", iterations: bestTm.iterations || {} }
    });

    // Флаг снимаем до ответа: UI может сразу прислать «continue»
    isRunning = false;
    self.postMessage({ status: "success", data: cleanResult });
}

self.onmessage = async (e) => {
    const { command = "start", ...data } = e.data || {};

    if (command === "finish_now") {
        stopRequested = true;
        return;
    }
    if (isRunning) {
        self.postMessage({ status: "error", error: "Optimization is already running." });
        return;
    }
    if (command === "start") lastRun = null;

    stopRequested = false;
    isRunning = true;
    try {
        await run(command, data);
    } catch (error) {
        isRunning = false;
        self.postMessage({ status: "error", error: error?.message || String(error) });
    }
};
