// Варианты цели нагрева и точности и правило для температур: одни и те же в окне настроек и в строке настроек у результатов нагрева
import { ACCURACY_MODES, ACCURACY_TOLERANCES, FORMING_CENTER_TARGET } from "../simulation/heating2DModel";

// short — в строке настроек; note — что значит цель, видно под полем значения
export const TARGET_TYPES = [
    { value: FORMING_CENTER_TARGET, label: "Mean at bending", short: "Mean", unit: "°C", note: "Heats until the sheet, after the pause, is as close as possible to this temperature through its whole thickness. By default it is the middle of the material's forming range." },
    { value: "minTemperature", label: "Min. temperature", short: "Min", unit: "°C", note: "Heats until the coldest point of the thickness reaches this temperature. The cooling during the pause is not taken into account. By default it is the middle of the material's forming range." },
    { value: "surfaceTemperature", label: "Surface", short: "Surface", unit: "°C", note: "Heats until the hotter of the two surfaces reaches this temperature. The inside of the sheet stays colder. By default it is the middle of the material's forming range." },
    { value: "time", label: "Time", short: "Time", unit: "s", note: "Heats for exactly this time, whatever temperature the sheet reaches. By default it is the last calculated heating time of this part." }
];
export const targetTypeOf = (target) => TARGET_TYPES.find((t) => t.value === target?.type) || TARGET_TYPES[0];

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Допуски режима: ошибка температуры и времени нагрева (если время не задано)
const toleranceHint = (mode, targetType) => {
    const { temperatureK, heatingTimeS } = ACCURACY_TOLERANCES[mode];
    return targetType === "time" ? `±${temperatureK} K` : `±${temperatureK} K · ±${heatingTimeS} s`;
};

// Пояснение к своему режиму точности: общая цель или заданные части
const customHint = (p) => {
    if (!p) return null;
    if (Number.isFinite(p.errorTargetK)) return `±${p.errorTargetK} K`;
    const parts = [p.gridErrorXK, p.gridErrorYK, p.timeToleranceK].filter(Number.isFinite);
    return parts.length ? "per part" : null;
};

// Точность: режим из списка или свой (объект параметров, обычно из оптимизатора). Свой остаётся в списке и после
// перехода на готовый режим. choose(режим) — изменения для параметров симуляции
export function accuracyChoice(simulation) {
    const { accuracyMode = "optimal", customAccuracyParams = null, target } = simulation ?? {};
    const isCustom = typeof accuracyMode === "object" && accuracyMode !== null;
    const custom = isCustom ? accuracyMode : customAccuracyParams;
    return {
        value: isCustom ? "custom" : accuracyMode,
        options: [
            ...ACCURACY_MODES.map((m) => ({ value: m, label: capitalize(m), hint: toleranceHint(m, targetTypeOf(target).value) })),
            ...(custom ? [{ value: "custom", label: "Custom", hint: customHint(custom) }] : [])
        ],
        choose: (v) => (v === "custom" ? { accuracyMode: custom } : { accuracyMode: v, ...(custom ? { customAccuracyParams: custom } : {}) })
    };
}

// Воздух, окружение (излучение) и лист до нагрева обычно одной температуры — тогда меняются вместе с воздухом
export const areTemperaturesLinked = (t) => t?.ambientC === t?.ambientRadiationC && t?.ambientC === t?.initialC;
export const withAmbient = (temperatures, ambientC, linked) => (
    linked ? { ambientC, ambientRadiationC: ambientC, initialC: ambientC } : { ...temperatures, ambientC }
);
