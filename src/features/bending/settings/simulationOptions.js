// Варианты цели нагрева и точности и правило для температур: одни и те же в окне настроек и в строке настроек у результатов нагрева
import { ACCURACY_MODES, ACCURACY_TOLERANCES, FORMING_CENTER_TARGET } from "../simulation/heating2DModel";
import { formatNumber, unitText } from "../../../shared/i18n/format";

// name — раздел словаря: label, short (в строке настроек), note (что значит цель, видно под полем значения)
export const TARGET_TYPES = [
    { value: FORMING_CENTER_TARGET, name: "target.mean", unit: "°C" },
    { value: "minTemperature", name: "target.min", unit: "°C" },
    { value: "surfaceTemperature", name: "target.surface", unit: "°C" },
    { value: "time", name: "target.time", unit: "s" }
];
export const targetTypeOf = (target) => TARGET_TYPES.find((t) => t.value === target?.type) || TARGET_TYPES[0];

// Допуски режима: ошибка температуры и времени нагрева (если время не задано)
const toleranceHint = (mode, targetType) => {
    const { temperatureK, heatingTimeS } = ACCURACY_TOLERANCES[mode];
    const temperature = `±${formatNumber(temperatureK)}\u00A0${unitText("K")}`;
    return targetType === "time" ? temperature : `${temperature} · ±${formatNumber(heatingTimeS)}\u00A0${unitText("s")}`;
};

// Пояснение к своему режиму точности: общая цель или заданные части
const customHint = (t, p) => {
    if (!p) return null;
    if (Number.isFinite(p.errorTargetK)) return `±${formatNumber(p.errorTargetK)} ${unitText("K")}`;
    const parts = [p.gridErrorXK, p.gridErrorYK, p.timeToleranceK].filter(Number.isFinite);
    return parts.length ? t("sim.perPart") : null;
};

// Точность: режим из списка или свой (объект параметров, обычно из оптимизатора). Свой остаётся в списке и после
// перехода на готовый режим. choose(режим) — изменения для параметров симуляции
export function accuracyChoice(t, simulation) {
    const { accuracyMode = "optimal", customAccuracyParams = null, target } = simulation ?? {};
    const isCustom = typeof accuracyMode === "object" && accuracyMode !== null;
    const custom = isCustom ? accuracyMode : customAccuracyParams;
    return {
        value: isCustom ? "custom" : accuracyMode,
        options: [
            ...ACCURACY_MODES.map((m) => ({ value: m, label: t(`sim.${m}`), hint: toleranceHint(m, targetTypeOf(target).value) })),
            ...(custom ? [{ value: "custom", label: t("sim.custom"), hint: customHint(t, custom) }] : [])
        ],
        choose: (v) => (v === "custom" ? { accuracyMode: custom } : { accuracyMode: v, ...(custom ? { customAccuracyParams: custom } : {}) })
    };
}

// Воздух, окружение (излучение) и лист до нагрева обычно одной температуры — тогда меняются вместе с воздухом
export const areTemperaturesLinked = (t) => t?.ambientC === t?.ambientRadiationC && t?.ambientC === t?.initialC;
export const withAmbient = (temperatures, ambientC, linked) => (
    linked ? { ambientC, ambientRadiationC: ambientC, initialC: ambientC } : { ...temperatures, ambientC }
);
