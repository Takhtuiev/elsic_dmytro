/* eslint-disable no-restricted-globals */
import { prepareGeometryData } from "./prepareGeometryData";
import {simulate2DHeating} from "./heating2DModel";
import { coldPointC, computePhaseRange } from "./phaseRange";

// Диапазон по фазе регулятора считается после основного расчёта, по шагу с паузами: новое сообщение
// (новые параметры или отмена) его прерывает — worker не пересоздаётся, кэш сеток сохраняется.
// phaseToken — номер текущего обхода; устаревший обход ничего не отправляет
let phaseToken = 0;

const runPhaseRange = async (profile, requestId, heatingTimeS) => {
    const token = ++phaseToken;
    const alive = () => token === phaseToken;
    try {
        const range = await computePhaseRange(profile, {
            heatingTimeS,
            shouldStop: () => !alive(),
            onProgress: (done, total) => {
                if (alive()) self.postMessage({ type: "PHASE_PROGRESS", requestId, done, total });
            }
        });
        if (alive() && range !== undefined) self.postMessage({ type: "PHASE_RESULT", requestId, range });
    } catch (error) {
        if (alive()) self.postMessage({ type: "PHASE_ERROR", requestId, error: error.message });
    }
};

self.onmessage = (event) => {
    const { type, profile, requestId, heatingTimeS } = event.data;
    if (type === "PHASE_CANCEL") {
        phaseToken++;
        return;
    }
    if (type === "PHASE_RANGE") {
        runPhaseRange(profile, requestId, heatingTimeS);
        return;
    }
    // основной расчёт прерывает обход фазы (если он идёт)
    phaseToken++;

    if (!profile?.thickness || !profile?.material || !profile?.machine || !profile.simulation) {
        self.postMessage({ type: "SUCCESS", result2D: null, geometryData: null });
        return;
    }

    try {
        const ui = profile.simulation?.ui;
        const shouldStoreHistory = Boolean(
            ui?.showTimeDynamics || (ui?.showHeaterDynamics ?? true)
        );

        // Прогресс модель считает сама — по доле нагрузки (подбор сеток + расчёт)
        const result2D = simulate2DHeating({
            thicknessMm: profile.thickness,
            material: profile.material,
            machine: profile.machine,
            simulation: profile.simulation,
            storeHistory: shouldStoreHistory,
            onProgress: (percent) => {
                self.postMessage({ type: "PROGRESS", percent });
            }
        });

        //console.log(result2D)
        // Формируем легкий объект ответа БЕЗ свойства temperatureProfile
        const metaData = {
            heatingTimeSeconds: result2D?.heatingTimeSeconds,
            coolingTimeSeconds: result2D?.coolingTimeSeconds,
            status: result2D?.status,
            warnings: result2D?.warnings,
            reachedTarget: result2D?.reachedTarget,
            heatingPeakTemperature: result2D?.heatingPeakTemperature,
            // холодная точка по толщине в конце нагрева (профиль температуры в интерфейс не передаётся)
            coldPointC: coldPointC(result2D),
            technicalMetrics: result2D?.technicalMetrics // Прокидываем объединенную структуру
        };

        const geometryData = prepareGeometryData(
            profile.material,
            result2D,
            profile.simulation?.ui
        );

        self.postMessage({
            type: "SUCCESS",
            result2D: metaData,
            geometryData
        });


    } catch (error) {
        self.postMessage({ type: "ERROR", error: error.message, result2D: null, geometryData: null });
    }
};
