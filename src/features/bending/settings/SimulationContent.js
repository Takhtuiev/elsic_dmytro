// Окно настроек расчёта нагрева: цель, точность, условия. После «Apply» они запоминаются в учётной записи
// (кроме относящихся к одной детали — см. simulationSettings.js)
import React, { useCallback, useEffect, useState } from "react";
import { Box, Button, FormControlLabel, Switch, Typography } from "@mui/material";
import { createSimulation, defaultTargetValue } from "../simulation/simulationSettings";
import { TARGET_TYPES, accuracyChoice, targetTypeOf } from "./simulationOptions";
import { NumberRow, SegmentedRow, SettingsSection, ToggleRow } from "./settingsKit";

// material и heatingTimeS (последний расчёт этой детали) — для значения цели при её выборе
export default function SimulationContent({ value = {}, onChange, material, heatingTimeS }) {
    const {
        temperatures,
        cooling,
        target,
        stopAtMaxTemperature,
        maxTimeSeconds,
        oneDimensional = false
    } = value;

    const [linkTemps, setLinkTemps] = useState(true);
    useEffect(() => {
        setLinkTemps(temperatures?.ambientC === temperatures?.ambientRadiationC && temperatures?.ambientC === temperatures?.initialC);
    }, [temperatures?.ambientC, temperatures?.ambientRadiationC, temperatures?.initialC]);

    const update = useCallback((patch) => onChange?.({ ...value, ...(typeof patch === "function" ? patch(value) : patch) }), [value, onChange]);

    const targetType = targetTypeOf(target);
    const accuracy = accuracyChoice(value);

    const setTemp = (key) => (v) => update((prev) => ({
        temperatures: linkTemps && key === "ambientC"
            ? { ambientC: v, ambientRadiationC: v, initialC: v }
            : { ...(prev.temperatures ?? {}), [key]: v }
    }));
    const toggleLink = (checked) => {
        setLinkTemps(checked);
        if (checked) {
            update((prev) => ({
                temperatures: { ambientC: prev.temperatures?.ambientC, ambientRadiationC: prev.temperatures?.ambientC, initialC: prev.temperatures?.ambientC }
            }));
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
                <SettingsSection title="Heating target">
                    <SegmentedRow
                        value={targetType.value}
                        options={TARGET_TYPES.map((t) => ({ value: t.value, label: t.label }))}
                        onChange={(v) => update({ target: { type: v, value: defaultTargetValue(v, { material, heatingTimeS }) } })}
                    />
                    <NumberRow
                        label="Target value"
                        value={target?.value}
                        onChange={(v) => update((prev) => ({ target: { ...prev.target, value: v } }))}
                        unit={targetType.unit}
                    />
                    <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4, py: 0.5 }}>{targetType.note}</Typography>
                </SettingsSection>

                <SettingsSection title="Solver">
                    <SegmentedRow label="Accuracy (max. calculation error)" value={accuracy.value} options={accuracy.options} onChange={(v) => update(accuracy.choose(v))} />
                    <NumberRow
                        label="Max. simulation time"
                        hint="stops if the target is not reached"
                        value={maxTimeSeconds}
                        onChange={(v) => update({ maxTimeSeconds: v })}
                        unit="s"
                    />
                    <ToggleRow
                        label="Stop at maximum temperature"
                        hint="when the surface reaches the decomposition temperature"
                        checked={stopAtMaxTemperature}
                        onChange={(c) => update({ stopAtMaxTemperature: c })}
                    />
                    <ToggleRow
                        label="1D model"
                        hint="through thickness only, no lateral heat flow"
                        checked={oneDimensional}
                        onChange={(c) => update({ oneDimensional: c })}
                    />
                </SettingsSection>
            </Box>

            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                <SettingsSection
                    title="Temperatures"
                    action={(
                        <FormControlLabel
                            control={<Switch size="small" checked={linkTemps} onChange={(e) => toggleLink(e.target.checked)} />}
                            label={<Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>Same for all</Typography>}
                            labelPlacement="start"
                            sx={{ m: 0, gap: 0.5 }}
                        />
                    )}
                >
                    <NumberRow label="Ambient air" value={temperatures?.ambientC} onChange={setTemp("ambientC")} unit="°C" />
                    <NumberRow label="Ambient radiation" hint="surroundings the sheet radiates to" value={temperatures?.ambientRadiationC} onChange={setTemp("ambientRadiationC")} unit="°C" disabled={linkTemps} />
                    <NumberRow label="Initial sheet" value={temperatures?.initialC} onChange={setTemp("initialC")} unit="°C" disabled={linkTemps} />
                </SettingsSection>

                <SettingsSection title="Pause before bending">
                    <NumberRow
                        label="Pause time"
                        hint="transfer from heater to bending"
                        value={cooling?.timeSeconds}
                        onChange={(v) => update((prev) => ({ cooling: { ...prev.cooling, timeSeconds: v } }))}
                        unit="s"
                    />
                    <NumberRow
                        label="Air convection"
                        hint="heat transfer coefficient"
                        value={cooling?.convectiveHeatTransferCoefficient}
                        onChange={(v) => update((prev) => ({ cooling: { ...prev.cooling, convectiveHeatTransferCoefficient: v } }))}
                        unit="W/(m²·K)"
                    />
                </SettingsSection>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Typography sx={{ flex: 1, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4 }}>
                        Saved to your account for the next calculations, except the target value, target time, 1D model and custom accuracy.
                    </Typography>
                    <Button size="small" variant="outlined" onClick={() => onChange?.(createSimulation(material))} sx={{ textTransform: "none", whiteSpace: "nowrap" }}>
                        Reset to defaults
                    </Button>
                </Box>
            </Box>
        </Box>
    );
}
