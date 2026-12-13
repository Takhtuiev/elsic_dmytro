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
    const workerRef = useRef(null);
    const busyRef = useRef(false);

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
            return undefined;
        }

        setIsCalculating(true);
        setProgress(0);
        let isCancelled = false;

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
        };
    }, [physicsProfile, validationError]);

    return { result2D, isCalculating, progress };
};
