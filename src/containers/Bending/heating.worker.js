/* eslint-disable no-restricted-globals */
import { prepareGeometryData } from "./prepareGeometryData";
import {simulate2DHeating} from "./Heating2DSimulation/heating2DModel";

self.onmessage = (event) => {
    const { profile } = event.data;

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
