// Параметры симуляции: значения по умолчанию, что из них запоминается в учётной записи и как восстанавливается.
// Не запоминается то, что относится к одной детали или к проверке: время цели, температура цели (берётся из
// материала), 1D-модель и свои параметры точности
import { FORMING_CENTER_TARGET } from "./heating2DModel";

export const DEFAULT_SIMULATION = {
    target: { type: FORMING_CENTER_TARGET },   // средняя по толщине в момент гибки; температура — из материала
    oneDimensional: false,                     // true — расчёт только по толщине (1D)
    temperatures: { ambientC: 20, ambientRadiationC: 20, initialC: 20 },
    cooling: { timeSeconds: 10, convectiveHeatTransferCoefficient: 8 },
    stopAtMaxTemperature: false,
    maxTimeSeconds: 1800,
    accuracyMode: "optimal"                    // "fast" | "optimal" | "accurate" | объект своих параметров
};

// Время цели, пока для детали ещё нет расчёта, с
export const FALLBACK_TARGET_TIME_S = 120;

const isTemperatureTarget = (type) => type !== "time";

// Середина зоны формования материала, °C
export const formingMiddle = (material) => {
    const v = (Number(material?.minFormingTemp) + Number(material?.maxFormingTemp)) / 2;
    return Number.isFinite(v) ? v : undefined;
};

// Значение цели при её выборе: температура — из материала, время — уже рассчитанное для этой детали
export const defaultTargetValue = (type, { material, heatingTimeS }) => (type === "time"
    ? (heatingTimeS > 0 ? Math.round(heatingTimeS) : FALLBACK_TARGET_TIME_S)
    : formingMiddle(material));

// Другой материал: температура цели, взятая из прежнего материала или не подходящая новому, — его середина
export function retargetSimulation(simulation, previous, material) {
    const { type, value } = simulation?.target ?? {};
    if (!isTemperatureTarget(type)) return simulation;
    const fits = value >= Number(material?.minFormingTemp) && value <= Number(material?.maxFormingTemp);
    if (fits && value !== formingMiddle(previous)) return simulation;
    return { ...simulation, target: { ...simulation.target, value: formingMiddle(material) } };
}

// Параметры нового расчёта: по умолчанию, поверх — сохранённые пользователем
export function createSimulation(material, saved = {}) {
    const type = saved.targetType ?? DEFAULT_SIMULATION.target.type;
    return {
        ...DEFAULT_SIMULATION,
        target: { type, value: formingMiddle(material) },
        temperatures: { ...DEFAULT_SIMULATION.temperatures, ...saved.temperatures },
        cooling: { ...DEFAULT_SIMULATION.cooling, ...saved.cooling },
        stopAtMaxTemperature: saved.stopAtMaxTemperature ?? DEFAULT_SIMULATION.stopAtMaxTemperature,
        maxTimeSeconds: saved.maxTimeSeconds ?? DEFAULT_SIMULATION.maxTimeSeconds,
        accuracyMode: saved.accuracyMode ?? DEFAULT_SIMULATION.accuracyMode
    };
}

const numbersOnly = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => typeof v === "number" && Number.isFinite(v)));

// Что сохранить; previous — сохранённое раньше: остаётся вместо того, что не запоминается
export function savedSimulation(simulation, previous = {}) {
    const { target, accuracyMode, maxTimeSeconds, stopAtMaxTemperature, temperatures, cooling } = simulation;
    const targetType = target?.type === "time" ? previous.targetType : target?.type;
    const accuracy = typeof accuracyMode === "string" ? accuracyMode : previous.accuracyMode;
    return {
        ...(targetType && { targetType }),
        ...(accuracy && { accuracyMode: accuracy }),
        stopAtMaxTemperature: Boolean(stopAtMaxTemperature),
        ...(maxTimeSeconds > 0 && { maxTimeSeconds }),
        temperatures: numbersOnly(temperatures),
        cooling: numbersOnly(cooling)
    };
}

// Чем условия расчёта отличаются от стандартных: от них зависит результат, и у другого пользователя он будет другим
const COMPARED = [
    { path: ["cooling", "timeSeconds"], label: "sim.condPause", unit: "s" },
    { path: ["cooling", "convectiveHeatTransferCoefficient"], label: "sim.condConvection", unit: "W/(m²·K)" },
    { path: ["temperatures", "ambientC"], label: "sim.condAir", unit: "°C" },
    { path: ["temperatures", "ambientRadiationC"], label: "sim.condSurroundings", unit: "°C" },
    { path: ["temperatures", "initialC"], label: "sim.condSheet", unit: "°C" }
];
export const changedConditions = (simulation) => COMPARED
    .map(({ path: [group, key], label, unit }) => ({ key, label, unit, value: simulation?.[group]?.[key], standard: DEFAULT_SIMULATION[group][key] }))
    .filter((c) => c.value !== c.standard);
