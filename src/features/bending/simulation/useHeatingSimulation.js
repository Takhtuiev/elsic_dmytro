import { useEffect, useRef, useState } from "react";
import { meanHeaterMachine } from "./phaseRange";

// Пауза после последнего изменения перед запуском расчёта: при наборе числа
// не запускается симуляция на каждую цифру
const DEBOUNCE_MS = 250;

// Диапазон по фазе есть смысл искать, если расчёт удался и цель достигнута
const canFindRange = (result) => result.status?.type !== "error" && result.reachedTarget !== false;

// Owns Worker lifecycle; the heating algorithm remains in heating.worker.js.
// Предыдущий результат остаётся на экране, пока считается новый.
// Свободный worker используется снова: код уже скомпилирован, а кэши модели (доли излучения короба,
// изломы) заполнены — повторный расчёт в 2–3 раза быстрее первого. Если worker ещё считает прежние
// параметры, он останавливается и создаётся новый (расчёт внутри worker не прерывается иначе)
// Основной расчёт — при средней температуре ТЭНов (без колебаний регулятора): это среднее по фазам.
// phaseOverride — { phase, heatingTimeS }: просмотр результата при фазе регулятора и заданном времени
// нагрева (кнопки диапазона по фазе): пересчитывается основной расчёт, найденный диапазон не меняется.
// Диапазон по фазе считается при времени нагрева основного расчёта.
// Расчёт запускается, только если изменились сами значения (physicsProfile.key). Последний основной результат
// запоминается: вернулись к тем же значениям или к основному расчёту после просмотра фазы — он виден сразу
export const useHeatingSimulation = (physicsProfile, validationError, phaseOverride = null) => {
    const [result2D, setResult2D] = useState(null);
    const [isCalculating, setIsCalculating] = useState(false);
    const [progress, setProgress] = useState(0);
    // Диапазон по фазе регулятора — в фоне после основного расчёта:
    // { status: "running" | "done" | "error" | "none", done, total, range }
    const [phaseRange, setPhaseRange] = useState(null);
    const workerRef = useRef(null);
    const busyRef = useRef(false);
    const requestRef = useRef(0);
    // последний основной расчёт: { key, result2D, range } (range — найденный диапазон по фазе или null)
    const [main, setMain] = useState(null);
    const mainRef = useRef(null);

    // Страница закрыта — worker больше не нужен
    useEffect(() => () => {
        workerRef.current?.terminate();
        workerRef.current = null;
    }, []);

    useEffect(() => {
        if (!physicsProfile || validationError) {
            setResult2D(null);
            setIsCalculating(false);
            setProgress(0);
            setPhaseRange(null);
            workerRef.current?.postMessage({ type: "PHASE_CANCEL" });
            return undefined;
        }

        const remember = (value) => {
            mainRef.current = value;
            setMain(value);
        };
        const known = mainRef.current?.key === physicsProfile.key ? mainRef.current : null;
        const isDone = Boolean(known) && phaseOverride == null; // считать нечего
        if (isDone) setResult2D(known.result2D);
        setIsCalculating(!isDone);
        setProgress(isDone ? 100 : 0);
        setPhaseRange(known?.range ?? null);
        if (isDone && (known.range || !canFindRange(known.result2D))) return undefined;

        const runProfile = phaseOverride == null
            ? { ...physicsProfile, machine: meanHeaterMachine(physicsProfile.machine) }
            : {
                ...physicsProfile,
                machine: { ...physicsProfile.machine, pidPhaseOffsetSeconds: phaseOverride.phase },
                simulation: { ...physicsProfile.simulation, target: { type: "time", value: phaseOverride.heatingTimeS } }
            };
        let isCancelled = false;
        const requestId = ++requestRef.current;

        const fail = (message) => {
            setResult2D({ status: { type: "error", message }, geometryData: null });
            setProgress(0);
            setIsCalculating(false);
        };
        const dropWorker = () => {
            workerRef.current?.terminate();
            workerRef.current = null;
            busyRef.current = false;
        };

        // в фоне — диапазон по фазе регулятора (те же параметры, сетки из кэша)
        const findRange = (worker, mainResult) => {
            setPhaseRange({ status: "running", done: 0, total: null });
            worker.postMessage({ type: "PHASE_RANGE", profile: physicsProfile, requestId, heatingTimeS: mainResult.heatingTimeSeconds });
        };

        const timer = setTimeout(() => {
            if (busyRef.current) dropWorker();
            if (!workerRef.current) {
                workerRef.current = new Worker(
                    new URL("./heating.worker.js", import.meta.url),
                    { type: "module" }
                );
            }
            const worker = workerRef.current;

            worker.onmessage = (event) => {
                const { type, percent, result2D: workerResult, geometryData, error } = event.data;
                // обход фазы: только для своего запроса; worker при этом свободен для нового расчёта
                if (type === "PHASE_PROGRESS" || type === "PHASE_RESULT" || type === "PHASE_ERROR") {
                    if (isCancelled || event.data.requestId !== requestId) return;
                    if (type === "PHASE_PROGRESS") setPhaseRange((prev) => ({ ...(prev || {}), status: "running", done: event.data.done, total: event.data.total }));
                    else if (type === "PHASE_RESULT") {
                        const range = event.data.range ? { status: "done", range: event.data.range } : { status: "none" };
                        remember({ ...mainRef.current, range });
                        setPhaseRange(range);
                    }
                    else setPhaseRange({ status: "error", error: event.data.error });
                    return;
                }
                if (type !== "PROGRESS") busyRef.current = false;
                if (isCancelled) return;

                if (type === "PROGRESS") {
                    setProgress(Math.round(percent));
                    return;
                }

                if (error || type === "ERROR") {
                    console.error("Heating worker error:", error);
                    fail(error || "Critical calculation error");
                } else {
                    // Успешный расчёт ("ok") или физическое предупреждение ("warn")
                    // viewPhase — при какой фазе посчитан (null — средняя температура ТЭНов)
                    const result = workerResult ? { ...workerResult, geometryData, viewPhase: phaseOverride ? phaseOverride.phase : null } : null;
                    setResult2D(result);
                    setProgress(100);
                    setIsCalculating(false);
                    if (phaseOverride == null && result) {
                        remember({ key: physicsProfile.key, result2D: result, range: null });
                        if (canFindRange(result)) findRange(worker, result);
                    }
                }
            };

            worker.onerror = (event) => {
                dropWorker();
                if (isCancelled) return;
                console.error("Heating worker error:", event);
                fail(event?.message || "Calculation worker failed");
            };

            if (isDone) {
                findRange(worker, known.result2D);
            } else {
                busyRef.current = true;
                worker.postMessage({ profile: runProfile });
            }
        }, DEBOUNCE_MS);

        return () => {
            isCancelled = true;
            clearTimeout(timer);
            // параметры меняются — фоновый обход фазы прежних параметров больше не нужен
            workerRef.current?.postMessage({ type: "PHASE_CANCEL" });
        };
    }, [physicsProfile, validationError, phaseOverride]);

    // mainResult — основной расчёт текущих значений, и когда result2D показывает другую фазу
    return { result2D, mainResult: main && main.key === physicsProfile?.key ? main.result2D : null, isCalculating, progress, phaseRange };
};
