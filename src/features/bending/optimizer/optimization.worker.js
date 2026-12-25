/* eslint-disable no-restricted-globals */
import { optimizeForMaxSpeed, createProfileContext } from "./optimizer.js";
import { simulate2DHeating } from "../simulation/heating2DModel.js";
import { resolveOptimizerTask, DEFAULT_TASK_ID } from "./optimizer.config.js";

// Не чаще одного обновления прогресса в UI за этот интервал (мс)
const UI_TICK_INTERVAL_MS = 50;

const getTimestamp = () => new Date().toLocaleTimeString("uk-UA", { hour12: false });

// Состояние предыдущего запуска: «Продолжить» обязано работать с теми же
// исходными данными и той же задачей, на которых обучена модель
let lastRun = null; // { resumeState, baseParams, taskId, paramOverrides, runCache }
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

// Задача с несколькими целями (task.goals): параметры одни, у каждой цели своя метрика и направление.
// У каждой цели свой байесовский поиск (своя модель по своей метрике); шаг получает цель, обещающая больше различимых улучшений.
// Расчёты общие: каждый расчёт оценивается по всем метрикам, а точку, посчитанную одной целью,
// остальные получают готовой (replay — регистрируется как наблюдение без нового расчёта). Чей шаг —
// по ожидаемому улучшению целей; сошедшаяся цель выбывает. Стартовые точки — общие, их считает первая цель
// resume — состояние прошлого запуска («Continue»): первый шаг каждой цели — как обычное продолжение
async function runGoals(task, baseParams, simulate, onProgress, resume = null) {
    const names = Object.keys(task.parameters);
    const paths = names.map((n) => task.parameters[n].path);
    const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
    const keyOf = (vals) => names.map((n) => Number(vals[n]).toPrecision(12)).join("|");
    const metricNames = Object.keys(task.metricsInfo || {});
    const objectiveName = task.spec?.objective?.name;

    // Общий кэш расчётов: ключ параметров → { step, params, values (все метрики), constraints, ok }
    const cache = resume ? new Map(resume.cache) : new Map();
    const order = resume ? [...resume.order] : []; // ключи успешных расчётов по порядку
    let lastStep = resume ? resume.lastStep : 0;
    // ключ → результат расчёта (для replay другим целям; при «Continue» — из прошлого запуска, в памяти потока)
    const results = resume?.results ? new Map(resume.results) : new Map();
    const posted = new Set(resume ? resume.posted : []);
    const goals = task.goals.map((g, index) => ({
        ...g, index, sub: g.task,
        state: resume?.goals?.[index]?.state || null,
        seen: resume?.goals?.[index]?.seen || 0,
        own: 0, done: false, result: null, continueTurn: Boolean(resume)
    }));
    let current = null;

    const sharedSimulate = (args) => {
        const vals = Object.fromEntries(names.map((n, i) => [n, getPath(args, paths[i])]));
        const key = keyOf(vals);
        if (results.has(key)) return results.get(key);
        let res;
        try {
            res = simulate(args);
        } catch (error) {
            // расчёт сорвался: строка журнала с ошибкой нужна и здесь, а результата для других целей нет
            lastStep++;
            cache.set(key, { step: lastStep, params: vals, values: {}, constraints: [], ok: false });
            throw error;
        }
        const ctx = createProfileContext(res);
        const statusType = res?.status?.type;
        const ok = Boolean(res?.temperatureProfile) && statusType !== "error" && statusType !== "abort";
        // значения всех метрик — по задачам целей (у каждой своя цель) и общей задаче (остальные метрики)
        const values = {};
        let constraints = [];
        if (ok) {
            const main = task.evaluateResult(res, args, ctx);
            values[main.objective.name] = main.objective.value;
            for (const c of main.constraints || []) values[c.name] = c.value;
            constraints = main.constraints || [];
            for (const g of goals) {
                const v = g.sub.evaluateResult(res, args, ctx)?.objective?.value;
                if (Number.isFinite(v)) values[g.metric] = v;
            }
        }
        lastStep++;
        results.set(key, res);
        cache.set(key, { step: lastStep, params: vals, values, constraints, ok });
        // расчёт с ранним обрывом (по метрике своей цели) другим целям не передаётся
        if (ok) order.push(key);
        return res;
    };

    // Строка журнала — одна на расчёт (повторы того же расчёта у других целей не показываются):
    // номер — общий, значения — все метрики
    const summaryFor = (entry, goal) => ({
        objective: { name: objectiveName, value: entry.values[objectiveName] ?? null, goal: goal?.goal || task.goal, unit: task.metricsInfo?.[objectiveName]?.unit },
        constraints: [
            ...metricNames.filter((n) => n !== objectiveName && !entry.constraints.some((c) => c.name === n))
                .map((n) => ({ name: n, value: entry.values[n] ?? null, feasible: true })),
            ...entry.constraints
        ]
    });
    const onStructuredLog = (stepMode, text, snapshot) => {
        const isStep = snapshot.candidateParams && Number.isFinite(snapshot.currentStepVisual) && !snapshot.isFinalReportMarker;
        if (!isStep) {
            postLog(stepMode, text, { ...snapshot, goal: current?.label });
            return;
        }
        const key = keyOf(snapshot.candidateParams);
        const entry = cache.get(key);
        if (!entry || posted.has(key)) return;
        posted.add(key);
        postLog(stepMode, text, { ...snapshot, currentStepVisual: entry.step, bestStepNumber: null, evaluationSummary: entry.ok ? summaryFor(entry, current) : snapshot.evaluationSummary, goal: current?.label });
    };

    const feasible = (e) => e.ok && (e.constraints || []).every((c) => c.feasible !== false);
    const bestFor = (g) => {
        const sign = g.goal === "max" ? 1 : -1;
        let best = null;
        for (const e of cache.values()) {
            const v = e.values[g.metric];
            if (feasible(e) && Number.isFinite(v) && (!best || sign * v > sign * best.values[g.metric])) best = e;
        }
        return best;
    };
    const total = (resume ? lastStep : task.budget.initPoints) + goals.reduce((sum, g) => sum + g.sub.budget.iterations, 0);

    const step = async (g, iterations) => {
        current = g;
        // точки, посчитанные другими целями с прошлого шага этой цели
        const replay = order.slice(g.seen).map((k) => cache.get(k).params);
        const result = await optimizeForMaxSpeed(baseParams, sharedSimulate, {
            task: { ...g.sub, budget: { ...g.sub.budget, iterations } },
            resumeState: g.state ? { ...g.state, restoreConvergence: !g.continueTurn } : null,
            replay,
            shouldStop: () => stopRequested,
            onProgress: (percent, _count, _total, snapshot) => onProgress(percent, lastStep + 1, total, { ...snapshot, currentStepVisual: lastStep + 1, goal: g.label, goalIndex: g.index, goalCount: goals.length }),
            onStructuredLog
        });
        g.seen = order.length;
        g.result = result;
        g.state = result.resumeState;
        g.continueTurn = false;
        if (result.metrics?.stoppedEarly) g.done = true;
    };

    if (!resume) {
        // стартовые точки — первая цель
        await step(goals[0], task.budget.initPoints);
        goals[0].done = false;
    }
    // Следующий шаг — цели, которая обещает больше различимых улучшений (ожидаемое улучшение её лучшего
    // кандидата на её прошлом шаге, в разрешениях её метрики). Цель без оценки (ещё не делала своего
    // шага) — первой; при равенстве — у которой меньше своих шагов
    const priority = (g) => (Number.isFinite(g.state?.expectedGain) ? g.state.expectedGain : Infinity);
    while (!stopRequested && goals.some((g) => !g.done)) {
        const g = goals.filter((x) => !x.done).reduce((a, x) => (priority(x) > priority(a) || (priority(x) === priority(a) && x.own < a.own) ? x : a));
        await step(g, 1);
        g.own++;
        if (g.own >= g.sub.budget.iterations) g.done = true;
    }

    // Итог каждой цели — лучший допустимый расчёт запуска по её метрике
    const extremes = goals.map((g) => {
        const best = bestFor(g);
        return { goal: g.goal, metric: g.metric, label: g.label, candidateParams: best ? best.params : null, value: best ? best.values[g.metric] : null, step: best ? best.step : null };
    });
    const last = goals.map((g) => g.result).filter(Boolean).pop();
    return {
        ...last,
        metrics: { ...(last?.metrics || {}), searchStepsMade: lastStep },
        extremes,
        resumeState: { multiGoal: { cache: [...cache], results, order, lastStep, posted: [...posted], goals: goals.map((g) => ({ state: g.state, seen: g.seen })) } }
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

    // готовые расчёты поиска: близкие допуски дают ту же сетку и тот же расчёт
    const runCache = isContinue ? lastRun.runCache : new Map();
    const simulate = (params) => simulate2DHeating({ ...params, runCache });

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

    const result = task.goals
        ? await runGoals(task, baseParams, simulate, onProgress, resumeState?.multiGoal || null)
        : await optimizeForMaxSpeed(baseParams, simulate, {
            task,
            resumeState,
            shouldStop: () => stopRequested,
            onProgress,
            onStructuredLog: postLog
        });

    lastRun = { resumeState: result.resumeState, baseParams, taskId, paramOverrides, runCache };
    const { resumeState: _omit, ...cleanResult } = result;
    const metrics = cleanResult.metrics || {};
    const bestTm = metrics.technicalMetrics || {};

    const finalMessage = stopRequested
        ? "Optimization stopped by user. Best parameters found so far are selected."
        : task.goals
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
