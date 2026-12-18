import { useEffect, useRef, useState } from "react";

// Пауза после последнего изменения перед запуском расчёта: при наборе числа
// не запускается симуляция на каждую цифру
const DEBOUNCE_MS = 250;

// Owns Worker lifecycle; the heating algorithm remains in heating.worker.js.
// Предыдущий результат остаётся на экране, пока считается новый.
// Свободный worker используется снова: код уже скомпилирован, а кэши модели (доли излучения короба,
// изломы) заполнены — повторный расчёт в 2–3 раза быстрее первого. Если worker ещё считает прежние
// параметры, он останавливается и создаётся новый (расчёт внутри worker не прерывается иначе)
export const useHeatingSimulation = (physicsProfile, validationError) => {
    const [result2D, setResult2D] = useState(null);
    const [isCalculating, setIsCalculating] = useState(false);
    const [progress, setProgress] = useState(0);
    // Диапазон по фазе регулятора — в фоне после основного расчёта:
    // { status: "running" | "done" | "error" | "none", done, total, range }
    const [phaseRange, setPhaseRange] = useState(null);
    const workerRef = useRef(null);
    const busyRef = useRef(false);
    const requestRef = useRef(0);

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

        setIsCalculating(true);
        setProgress(0);
        setPhaseRange(null);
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

        const timer = setTimeout(() => {
            if (busyRef.current) dropWorker();
            if (!workerRef.current) {
                workerRef.current = new Worker(
                    new URL("./heating.worker.js", import.meta.url),
                    { type: "module" }
                );
            }
            const worker = workerRef.current;
            busyRef.current = true;

            worker.onmessage = (event) => {
                const { type, percent, result2D: workerResult, geometryData, error } = event.data;
                // обход фазы: только для своего запроса; worker при этом свободен для нового расчёта
                if (type === "PHASE_PROGRESS" || type === "PHASE_RESULT" || type === "PHASE_ERROR") {
                    if (isCancelled || event.data.requestId !== requestId) return;
                    if (type === "PHASE_PROGRESS") setPhaseRange((prev) => ({ ...(prev || {}), status: "running", done: event.data.done, total: event.data.total }));
                    else if (type === "PHASE_RESULT") setPhaseRange(event.data.range ? { status: "done", range: event.data.range } : { status: "none" });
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
                    setResult2D(workerResult ? { ...workerResult, geometryData } : null);
                    setProgress(100);
                    setIsCalculating(false);
                    // расчёт удался — в фоне диапазон по фазе регулятора (те же параметры, сетки из кэша)
                    if (workerResult && workerResult.status?.type !== "error" && workerResult.reachedTarget !== false) {
                        setPhaseRange({ status: "running", done: 0, total: null });
                        worker.postMessage({ type: "PHASE_RANGE", profile: physicsProfile, requestId });
                    }
                }
            };

            worker.onerror = (event) => {
                dropWorker();
                if (isCancelled) return;
                console.error("Heating worker error:", event);
                fail(event?.message || "Calculation worker failed");
            };

            worker.postMessage({ profile: physicsProfile });
        }, DEBOUNCE_MS);

        return () => {
            isCancelled = true;
            clearTimeout(timer);
            // параметры меняются — фоновый обход фазы прежних параметров больше не нужен
            workerRef.current?.postMessage({ type: "PHASE_CANCEL" });
        };
    }, [physicsProfile, validationError]);

    return { result2D, isCalculating, progress, phaseRange };
};
