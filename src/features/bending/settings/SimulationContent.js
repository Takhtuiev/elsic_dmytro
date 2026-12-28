// Окно настроек расчёта нагрева: цель, точность, условия. После «Apply» они запоминаются в учётной записи
// (кроме относящихся к одной детали — см. simulationSettings.js)
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, FormControlLabel, Switch, Typography } from "@mui/material";
import { createSimulation, defaultTargetValue } from "../simulation/simulationSettings";
import { TARGET_TYPES, accuracyChoice, areTemperaturesLinked, targetTypeOf, withAmbient } from "./simulationOptions";
import { NumberRow, SegmentedRow, SettingsSection, ToggleRow } from "./settingsKit";

// material и heatingTimeS (последний расчёт этой детали) — для значения цели при её выборе
export default function SimulationContent({ value = {}, onChange, material, heatingTimeS }) {
    const { t } = useTranslation();
    const {
        temperatures,
        cooling,
        target,
        stopAtMaxTemperature,
        maxTimeSeconds,
        oneDimensional = false
    } = value;

    const [linkTemps, setLinkTemps] = useState(true);
    const areLinked = areTemperaturesLinked(temperatures);
    useEffect(() => { setLinkTemps(areLinked); }, [areLinked]);

    const update = useCallback((patch) => onChange?.({ ...value, ...(typeof patch === "function" ? patch(value) : patch) }), [value, onChange]);

    const targetType = targetTypeOf(target);
    const accuracy = accuracyChoice(t, value);

    const setTemp = (key) => (v) => update((prev) => ({
        temperatures: key === "ambientC" ? withAmbient(prev.temperatures, v, linkTemps) : { ...prev.temperatures, [key]: v }
    }));
    const toggleLink = (checked) => {
        setLinkTemps(checked);
        if (checked) {
            update((prev) => ({ temperatures: withAmbient(prev.temperatures, prev.temperatures?.ambientC, true) }));
        }
    };

    return (
        <Box
            sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
                columnGap: 3,
                rowGap: 1.75,
                alignItems: "start",
                width: "100%"
            }}
        >
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                <SettingsSection title={t("sim.heatingTarget")}>
                    <SegmentedRow
                        value={targetType.value}
                        options={TARGET_TYPES.map((type) => ({ value: type.value, label: t(`${type.name}.label`) }))}
                        onChange={(v) => update({ target: { type: v, value: defaultTargetValue(v, { material, heatingTimeS }) } })}
                    />
                    <NumberRow
                        label={t("sim.targetValue")}
                        value={target?.value}
                        onChange={(v) => update((prev) => ({ target: { ...prev.target, value: v } }))}
                        unit={targetType.unit}
                    />
                    <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4, py: 0.5 }}>{t(`${targetType.name}.note`)}</Typography>
                </SettingsSection>

                <SettingsSection title={t("sim.solver")}>
                    <SegmentedRow label={t("sim.accuracyLong")} value={accuracy.value} options={accuracy.options} onChange={(v) => update(accuracy.choose(v))} />
                    <NumberRow
                        label={t("sim.maxTime")}
                        hint={t("sim.maxTimeHint")}
                        value={maxTimeSeconds}
                        onChange={(v) => update({ maxTimeSeconds: v })}
                        unit="s"
                    />
                    <ToggleRow
                        label={t("sim.stopAtMax")}
                        hint={t("sim.stopAtMaxHint")}
                        checked={stopAtMaxTemperature}
                        onChange={(c) => update({ stopAtMaxTemperature: c })}
                    />
                    <ToggleRow
                        label={t("sim.oneD")}
                        hint={t("sim.oneDHint")}
                        checked={oneDimensional}
                        onChange={(c) => update({ oneDimensional: c })}
                    />
                </SettingsSection>
            </Box>

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                <SettingsSection
                    title={t("sim.temperatures")}
                    action={(
                        <FormControlLabel
                            control={<Switch size="small" checked={linkTemps} onChange={(e) => toggleLink(e.target.checked)} />}
                            label={<Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>{t("sim.sameForAll")}</Typography>}
                            labelPlacement="start"
                            sx={{ m: 0, gap: 0.5 }}
                        />
                    )}
                >
                    <NumberRow label={t("sim.ambientAir")} value={temperatures?.ambientC} onChange={setTemp("ambientC")} unit="°C" />
                    <NumberRow label={t("sim.radiation")} hint={t("sim.radiationHint")} value={temperatures?.ambientRadiationC} onChange={setTemp("ambientRadiationC")} unit="°C" disabled={linkTemps} />
                    <NumberRow label={t("sim.initialSheet")} value={temperatures?.initialC} onChange={setTemp("initialC")} unit="°C" disabled={linkTemps} />
                </SettingsSection>

                <SettingsSection title={t("sim.pauseBefore")}>
                    <NumberRow
                        label={t("sim.pauseTime")}
                        hint={t("sim.pauseTimeHint")}
                        value={cooling?.timeSeconds}
                        onChange={(v) => update((prev) => ({ cooling: { ...prev.cooling, timeSeconds: v } }))}
                        unit="s"
                    />
                    <NumberRow
                        label={t("sim.convection")}
                        hint={t("sim.convectionHint")}
                        value={cooling?.convectiveHeatTransferCoefficient}
                        onChange={(v) => update((prev) => ({ cooling: { ...prev.cooling, convectiveHeatTransferCoefficient: v } }))}
                        unit="W/(m²·K)"
                    />
                </SettingsSection>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Typography sx={{ flex: 1, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4 }}>
                        {t("sim.savedNote")}
                    </Typography>
                    <Button size="small" variant="outlined" onClick={() => onChange?.(createSimulation(material))} sx={{ textTransform: "none", whiteSpace: "nowrap" }}>
                        {t("sim.resetDefaults")}
                    </Button>
                </Box>
            </Box>
        </Box>
    );
}
