// Главные настройки расчёта нагрева — у его результатов: цель, пауза, воздух, точность. Каждая меняется на месте,
// остальные — в окне всех настроек
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Menu, MenuItem, MenuList, Typography } from "@mui/material";
import Figure from "../ui/Figure";
import { DraftPopover, ValueField } from "../ui/DraftPopover";
import { formatDuration, formatNumber, unitText } from "../../../shared/i18n/format";
import { NUMERIC_SX } from "../ui/uiKit";
import { changedConditions, defaultTargetValue } from "../simulation/simulationSettings";
import { TARGET_TYPES, accuracyOptions, areTemperaturesLinked, targetTypeOf, withAmbient } from "./simulationOptions";

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const secondsText = (s) => (isNumber(s) ? (Number.isInteger(s) ? formatDuration(s) : `${formatNumber(s)}${unitText("s")}`) : "—");

// heatingTimeS — последнее рассчитанное время: значение по умолчанию для цели «Time»
export default function SimulationBar({ simulation, material, heatingTimeS, onChange, saveError }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(null); // { what: "target" | "pause" | "air" | "accuracy", anchor }
    const close = () => setOpen(null);
    const show = (what) => (e) => setOpen({ what, anchor: e.currentTarget });
    const update = (patch) => onChange({ ...simulation, ...patch });

    const { target, cooling, temperatures, oneDimensional, accuracyMode } = simulation;
    const targetType = targetTypeOf(target);
    const accuracies = accuracyOptions(t, target);
    const accuracyLabel = accuracies.find((o) => o.value === accuracyMode)?.label ?? "—";
    const areLinked = areTemperaturesLinked(temperatures);
    // то, что видно в самой строке, не повторяется
    const shown = ["timeSeconds", "ambientC", ...(areLinked ? ["ambientRadiationC", "initialC"] : [])];
    const conditions = changedConditions(simulation).filter((c) => !shown.includes(c.key));
    const conditionList = (field) => conditions.map((c) => `${t(c.label)} ${c[field] === "" ? "—" : formatNumber(c[field])} ${unitText(c.unit)}`).join(", ");

    return (
        <Box sx={{ gridColumn: "1 / -1", minWidth: 0, pb: 0.75, borderBottom: "1px solid", borderColor: "divider" }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: { xs: "space-between", sm: "flex-start" }, columnGap: { xs: "10px", sm: 4 }, rowGap: 0.5, "--plate": { xs: "4px", sm: "6px" }, "@media screen": { px: "var(--plate)" } }}>
                <Figure label={`${t("sim.target")}, ${unitText(targetType.unit)}`} value={`${t(`${targetType.name}.short`)} ${isNumber(target?.value) ? formatNumber(target.value) : "—"}`} title={t(`${targetType.name}.label`)} isOpen={open?.what === "target"} onClick={show("target")} />
                <Figure label={t("sim.pause")} value={secondsText(cooling?.timeSeconds)} title={t("sim.pauseHint")} isOpen={open?.what === "pause"} onClick={show("pause")} />
                <Figure label={`${t("sim.air")}, °C`} value={isNumber(temperatures?.ambientC) ? formatNumber(temperatures.ambientC) : "—"} title={t("sim.ambientAir")} isOpen={open?.what === "air"} onClick={show("air")} />
                <Figure label={t("sim.accuracy")} value={`${accuracyLabel}${oneDimensional ? " · 1D" : ""}`} isOpen={open?.what === "accuracy"} onClick={show("accuracy")} />
            </Box>
            {conditions.length > 0 && (
                <Typography title={t("sim.standard", { list: conditionList("standard") })} sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.4 }}>
                    {t("sim.changed", { list: conditionList("value") })}
                </Typography>
            )}
            {saveError && (
                <Typography className="no-print" sx={{ fontSize: "0.75rem", color: "warning.main", lineHeight: 1.35, mt: 0.4 }}>
                    {t("common.notSavedToAccount")}
                </Typography>
            )}

            {open?.what === "target" && (
                <DraftPopover anchor={open.anchor} initial={target} isValid={(d) => isNumber(d.value) && d.value > 0} onApply={(d) => update({ target: d })} onClose={close}>
                    {(draft, setDraft, apply) => (
                        <>
                            <MenuList dense sx={{ pb: 0.5 }}>
                                {TARGET_TYPES.map(({ value, name }) => (
                                    <MenuItem
                                        key={value}
                                        selected={draft.type === value}
                                        onClick={() => { if (draft.type !== value) setDraft({ type: value, value: defaultTargetValue(value, { material, heatingTimeS }) }); }}
                                    >
                                        {t(`${name}.label`)}
                                    </MenuItem>
                                ))}
                            </MenuList>
                            <Box sx={{ px: 2, pt: 1, pb: 1.5 }}>
                                <ValueField label={t("sim.targetValue")} unit={targetTypeOf(draft).unit} value={draft.value} onChange={(value) => setDraft({ ...draft, value })} onEnter={apply} />
                                <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4, mt: 1 }}>{t(`${targetTypeOf(draft).name}.note`)}</Typography>
                            </Box>
                        </>
                    )}
                </DraftPopover>
            )}
            {open?.what === "pause" && (
                <DraftPopover anchor={open.anchor} initial={cooling?.timeSeconds} isValid={(v) => isNumber(v) && v >= 0} onApply={(timeSeconds) => update({ cooling: { ...cooling, timeSeconds } })} onClose={close}>
                    {(draft, setDraft, apply) => (
                        <Box sx={{ px: 2, pt: 2, pb: 1.5 }}>
                            <ValueField label={t("sim.pauseBefore")} unit="s" value={draft} onChange={setDraft} onEnter={apply} isFocused />
                        </Box>
                    )}
                </DraftPopover>
            )}
            {open?.what === "air" && (
                <DraftPopover anchor={open.anchor} initial={temperatures?.ambientC} isValid={isNumber} onApply={(v) => update({ temperatures: withAmbient(temperatures, v, areLinked) })} onClose={close}>
                    {(draft, setDraft, apply) => (
                        <Box sx={{ px: 2, pt: 2, pb: 1.5 }}>
                            <ValueField label={t("sim.ambientAir")} unit="°C" value={draft} onChange={setDraft} onEnter={apply} isFocused />
                            <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4, mt: 1 }}>
                                {areLinked
                                    ? t("sim.alsoSurroundings")
                                    : t("sim.separate", { r: temperatures?.ambientRadiationC ?? "—", s: temperatures?.initialC ?? "—" })}
                            </Typography>
                        </Box>
                    )}
                </DraftPopover>
            )}
            <Menu anchorEl={open?.anchor} open={open?.what === "accuracy"} onClose={close}>
                {accuracies.map((o) => (
                    <MenuItem key={o.value} dense selected={o.value === accuracyMode} onClick={() => { update({ accuracyMode: o.value }); close(); }} sx={{ justifyContent: "space-between", gap: 2 }}>
                        {o.label}
                        <Box component="span" sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary" }}>{o.hint}</Box>
                    </MenuItem>
                ))}
            </Menu>
        </Box>
    );
}
