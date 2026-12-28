// Главные настройки расчёта нагрева — у его результатов: цель, пауза, воздух, точность. Каждая меняется на месте,
// остальные — в окне всех настроек
import React, { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, InputAdornment, Menu, MenuItem, MenuList, Popover, TextField, Typography } from "@mui/material";
import Figure from "../ui/Figure";
import { formatDuration, formatNumber, unitText } from "../../../shared/i18n/format";
import { NUMERIC_SX } from "../ui/uiKit";
import { changedConditions, defaultTargetValue } from "../simulation/simulationSettings";
import { TARGET_TYPES, accuracyChoice, areTemperaturesLinked, targetTypeOf, withAmbient } from "./simulationOptions";

// Число в маленьком окне; 1rem — мельче iPhone при вводе увеличивает страницу. isFocused — курсор сразу в поле:
// клавиатура на телефоне появляется, только если он встал в этом же нажатии, поэтому useLayoutEffect
const ValueField = ({ label, unit, value, onChange, onEnter, isFocused }) => {
    const inputRef = useRef(null);
    useLayoutEffect(() => { if (isFocused) inputRef.current.focus({ preventScroll: true }); }, [isFocused]);
    return (
        <TextField
            label={label}
            type="number"
            size="small"
            fullWidth
            inputRef={inputRef}
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault(); // окно закроется, курсор вернётся на кнопку — и это же нажатие открыло бы его снова
                onEnter();
            }}
            slotProps={{
                htmlInput: { min: 0, step: "any", inputMode: "decimal", style: { ...NUMERIC_SX, fontSize: "1rem", textAlign: "right" } },
                input: { endAdornment: <InputAdornment position="end">{unitText(unit)}</InputAdornment> }
            }}
        />
    );
};

// Окно со значением: правка — в черновике, применяется при закрытии (нажатие рядом, Enter); Esc — не менять
const DraftPopover = ({ anchor, initial, isValid, onApply, onClose, children }) => {
    const [draft, setDraft] = useState(initial);
    const apply = () => {
        if (isValid(draft)) onApply(draft);
        onClose();
    };
    return (
        <Popover
            open
            anchorEl={anchor}
            onClose={(_, reason) => (reason === "escapeKeyDown" ? onClose() : apply())}
            anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
            slotProps={{ paper: { sx: { width: 260, maxWidth: "calc(100vw - 32px)" } } }}
        >
            {children(draft, setDraft, apply)}
        </Popover>
    );
};

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const secondsText = (s) => (isNumber(s) ? (Number.isInteger(s) ? formatDuration(s) : `${formatNumber(s)}${unitText("s")}`) : "—");

// heatingTimeS — последнее рассчитанное время: значение по умолчанию для цели «Time»
export default function SimulationBar({ simulation, material, heatingTimeS, onChange, saveError }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(null); // { what: "target" | "pause" | "air" | "accuracy", anchor }
    const close = () => setOpen(null);
    const show = (what) => (e) => setOpen({ what, anchor: e.currentTarget });
    const update = (patch) => onChange({ ...simulation, ...patch });

    const { target, cooling, temperatures, oneDimensional } = simulation;
    const targetType = targetTypeOf(target);
    const accuracy = accuracyChoice(t, simulation);
    const accuracyLabel = accuracy.options.find((o) => o.value === accuracy.value)?.label ?? "—";
    const areLinked = areTemperaturesLinked(temperatures);
    // то, что видно в самой строке, не повторяется
    const shown = ["timeSeconds", "ambientC", ...(areLinked ? ["ambientRadiationC", "initialC"] : [])];
    const conditions = changedConditions(simulation).filter((c) => !shown.includes(c.key));
    const conditionList = (field) => conditions.map((c) => `${t(c.label)} ${c[field] === "" ? "—" : formatNumber(c[field])} ${unitText(c.unit)}`).join(", ");

    return (
        <Box sx={{ gridColumn: "1 / -1", minWidth: 0, pb: 0.75, borderBottom: "1px solid", borderColor: "divider" }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: { xs: "space-between", sm: "flex-start" }, columnGap: { xs: 1, sm: 4 } }}>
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
                {accuracy.options.map((o) => (
                    <MenuItem key={o.value} dense selected={o.value === accuracy.value} onClick={() => { update(accuracy.choose(o.value)); close(); }} sx={{ justifyContent: "space-between", gap: 2 }}>
                        {o.label}
                        <Box component="span" sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary" }}>{o.hint}</Box>
                    </MenuItem>
                ))}
            </Menu>
        </Box>
    );
}
