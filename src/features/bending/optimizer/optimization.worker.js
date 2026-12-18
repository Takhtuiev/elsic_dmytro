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

// Составная задача: задачи последовательности решаются подряд тем же байесовским поиском. Следующая
// начинает со всеми расчётами предыдущих (наблюдения, модель, счётчик шагов): функция та же, меняется
// только цель. Лучшая точка новой цели среди уже посчитанных берётся из журнала шагов; области поиска
// и признаки сходимости — заново (они строились вокруг прежней цели)
async function runSequence(task, baseParams, paramOverrides, settingsOverrides, simulate, onProgress) {
    const steps = []; // посчитанные шаги: номер, параметры, метрики, сводка
    let current = null; // { goal, index }
    const onStructuredLog = (stepMode, text, snapshot) => {
        if (snapshot.candidateParams && Number.isFinite(snapshot.currentStepVisual) && !snapshot.isFinalReportMarker) {
            steps.push({ step: snapshot.currentStepVisual, status: snapshot.status, params: snapshot.candidateParams, technicalMetrics: snapshot.technicalMetrics, summary: snapshot.evaluationSummary });
        }
        postLog(stepMode, text, { ...snapshot, goal: current?.goal });
    };
    const feasible = (st) => st.status === "SUCCESS" && Number.isFinite(st.summary?.objective?.value)
        && (st.summary.constraints || []).every((c) => c.feasible !== false);
    const bestFor = (goal) => {
        const sign = goal === "max" ? 1 : -1;
        return steps.filter(feasible).reduce((a, st) => (!a || sign * st.summary.objective.value > sign * a.summary.objective.value ? st : a), null);
    };
    const subtasks = task.sequence.map((id) => resolveOptimizerTask(id, baseParams, paramOverrides, settingsOverrides));
    const total = subtasks.reduce((sum, t) => sum + t.budget.iterations, 0);
    const extremes = [];
    let state = null, last = null;
    for (const [index, sub] of subtasks.entries()) {
        if (stopRequested && last) break;
        current = { goal: sub.goal, index };
        if (state) {
            const goal = sub.goal;
            const best = bestFor(goal);
            const none = goal === "max" ? -Infinity : Infinity;
            state = {
                ...state,
                goalDirection: goal,
                leaderConverged: false,
                searchRegions: undefined,
                gBestMetrics: best ? best.technicalMetrics : null,
                gBestPhysical: best ? best.params : null,
                gBestLoad: best ? best.summary.objective.value : none,
                gBestConstraints: best ? (best.summary.constraints || []).map((c) => ({ name: c.name, value: c.value ?? null, min: c.min ?? null, max: c.max ?? null, violation: 0, feasible: true })) : null,
                lastSignificantBestLoad: best ? best.summary.objective.value : none,
                significantBestStep: best ? best.step : null,
                lastEvaluatedBestStepNumber: best ? best.step : null,
                fallbackMetrics: null, fallbackPhysical: null, fallbackLoad: none, fallbackConstraints: null, fallbackViolation: Infinity, fallbackObjective: none
            };
            postLog("SYSTEM", `Next goal: ${sub.label} — starting from ${steps.length} computed steps`, { status: "SUCCESS" });
        }
        last = await optimizeForMaxSpeed(baseParams, simulate, {
            task: sub,
            resumeState: state,
            shouldStop: () => stopRequested,
            onProgress: (percent, count, _total, snapshot) => onProgress(percent, count, total, { ...snapshot, goal: sub.goal, goalIndex: index, goalCount: subtasks.length }),
            onStructuredLog
        });
        state = last.resumeState;
        const m = last.metrics || {};
        extremes.push({ goal: sub.goal, label: sub.label, candidateParams: last.optimalLimits, value: m.achievedValue ?? null, step: m.bestStepNumber ?? null });
    }
    // Итог каждой цели — лучшая допустимая точка среди всех шагов запуска (следующий поиск может
    // случайно найти лучшую точку для прежней цели)
    for (const e of extremes) {
        const best = bestFor(e.goal), sign = e.goal === "max" ? 1 : -1;
        if (best && !(Number.isFinite(e.value) && sign * e.value >= sign * best.summary.objective.value)) {
            Object.assign(e, { candidateParams: best.params, value: best.summary.objective.value, step: best.step });
        }
    }
    return { ...last, extremes, resumeState: null };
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
        ? await runSequence(task, baseParams, paramOverrides, data.options?.settingsOverrides || null, simulate, onProgress)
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
