export const MACHINES = {

    MACHINE_LINE_1: {
        name: "H.P. Burger Line 1",

        rTool: 1.2,

        pidPhaseOffsetSeconds: 90,

        heaters: [
            {
                // top
                regulatorTemperatureC: 190,
                heaterTemperatureFactor: 1.45,
                heaterEmissivity: 0.90,
                radiationGain: 0.9,
                convectiveHeatTransferCoefficient: 8, //интенсивность конвекции под проёмом
                convectionTransitionFactor: 0.4, //ширина растекания горячего воздуха
                ambientConvectionCoefficient: 8.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
                pid: {
                    amplitudeC: 38, //38
                    periodSeconds: 245.0,
                    phaseSeconds: 0,
                    shape: 0.99
                }
            },
            {
                // bottom
                regulatorTemperatureC: 200,
                heaterTemperatureFactor: 1.6, // для модели короба
                convectiveHeatTransferCoefficient: 16,
                convectionTransitionFactor: 1.3,
                ambientConvectionCoefficient: 7.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
                pid: {
                    amplitudeC: 36, //36
                    periodSeconds: 245.0,
                    phaseSeconds: 136.48,
                    shape: 0.99
                }
            }
        ]
    },

    MACHINE_LINE_2: {
        name: "Line 2",

        rTool: 1.2,

        pidPhaseOffsetSeconds: 0,

        heaters: [
            {
                // top
                regulatorTemperatureC: 270,
                heaterTemperatureFactor: 1, // для модели короба
                heaterEmissivity: 0.90,
                radiationGain: 0.90,
                convectiveHeatTransferCoefficient: 8,
                ambientConvectionCoefficient: 8.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
                convectionTransitionFactor: 0.4,
                pid: {
                    amplitudeC: 12.0,
                    periodSeconds: 84.0,
                    phaseSeconds: 0,
                    shape: 0.70
                }
            },
            {
                // bottom
                regulatorTemperatureC: 280,
                heaterTemperatureFactor: 1.0, // для модели короба
                convectiveHeatTransferCoefficient: 16,
                ambientConvectionCoefficient: 7.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
                convectionTransitionFactor: 1.3,
                pid: {
                    amplitudeC: 6.2,
                    periodSeconds: 54.0,
                    phaseSeconds: 4.30,
                    shape: 0.70
                }
            }
        ]
    },

    MACHINE_LINE_3: {
        name: "Line 3",

        rTool: 1.2,

        heaters: [
            {
                // top
                regulatorTemperatureC: 190,
                heaterTemperatureFactor: 1.45,
                heaterEmissivity: 0.90,
                radiationGain: 0.9,
                convectiveHeatTransferCoefficient: 8, //интенсивность конвекции под проёмом
                convectionTransitionFactor: 0.4, //ширина растекания горячего воздуха
                ambientConvectionCoefficient: 8.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
            },
            {
                // bottom
                regulatorTemperatureC: 200,
                heaterTemperatureFactor: 1.6, // для модели короба
                convectiveHeatTransferCoefficient: 16,
                convectionTransitionFactor: 1.45,
                ambientConvectionCoefficient: 7.0,
                boxOpeningWidthMm: 10.0,
                boxOpeningDistanceMm: 8.0,
            }
        ]
    },

};



export const MATERIALS = {
    PVC_CAW_RED: {
        name: "SIMONA® PVC-CAW Red",

        density: 1380,              // кг/м³
        thermalConductivity: 0.15,  // Вт/(м·К)

        specificHeat: 1000,          // Базовая теплоемкость (число из паспорта)
        tgSpecificHeatJumpFactor: 1.30, // Коэффициент скачка (1.30 = +30%)
        tgTransitionWidthC: 10.0,    // Ширина зоны перехода в градусах (обычно 10)

        emissivity: 0.93,
        surfaceReflectance: 0.07,

        glassTransitionTemp: 80,    // °C (ниже материал хрупкий)
        minFormingTemp: 110,        // °C (нижняя граница формования)
        maxFormingTemp: 140,        // °C (верхняя граница формования)
        decompositionTemp: 180,     // °C (порог перегрева/брака поверхности)

        kFactor: 0.40,
    },

    PVC_CAW_DARK_GREY: {
        name: "SIMONA® PVC-CAW Dark Grey",

        density: 1380,              // кг/м³
        thermalConductivity: 0.15,  // Вт/(м·К)

        specificHeat: 1000,          // Базовая теплоемкость (число из паспорта)
        tgSpecificHeatJumpFactor: 1.30, // Коэффициент скачка (1.30 = +30%)
        tgTransitionWidthC: 10.0,    // Ширина зоны перехода в градусах (обычно 10)

        emissivity: 0.93,
        surfaceReflectance: 0.07,

        glassTransitionTemp: 80,    // °C
        minFormingTemp: 110,        // °C
        maxFormingTemp: 140,        // °C
        decompositionTemp: 180,     // °C

        kFactor: 0.40,
    },

    PVC_GLAS: {
        name: "SIMONA® PVC-GLAS",

        density: 1370,              // кг/м³
        thermalConductivity: 0.15,  // Вт/(м·К)

        specificHeat: 1000,          // Базовая теплоемкость (число из паспорта)
        tgSpecificHeatJumpFactor: 1.30, // Коэффициент скачка (1.30 = +30%)
        tgTransitionWidthC: 10.0,    // Ширина зоны перехода в градусах (обычно 10)

        emissivity: 0.92,
        surfaceReflectance: 0.08,

        glassTransitionTemp: 80,    // °C
        minFormingTemp: 115,        // °C (более узкий диапазон для сохранения прозрачности)
        maxFormingTemp: 135,        // °C
        decompositionTemp: 180,     // °C (порог помутнения и образования пузырьков)

        kFactor: 0.40,
    },

    POLYCARBONATE_STANDARD: {
        name: "Polycarbonate Standard",

        density: 1200,
        thermalConductivity: 0.20,

        specificHeat: 1200,          // Базовая теплоемкость (число из паспорта)
        tgSpecificHeatJumpFactor: 1.35, // Коэффициент скачка (1.40 = +40%)
        tgTransitionWidthC: 12.0,    // Ширина зоны перехода в градусах (обычно 10)


        emissivity: 0.93,
        surfaceReflectance: 0,

        glassTransitionTemp: 147,    // °C
        minFormingTemp: 180,        // °C (более узкий диапазон для сохранения прозрачности)
        maxFormingTemp: 210,        // °C
        decompositionTemp: 280,     // °C (порог помутнения и образования пузырьков)

        kFactor:0.40,
    }
};
