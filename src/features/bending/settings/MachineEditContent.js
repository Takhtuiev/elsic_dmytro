// Редактирование станка: имя, общие параметры, нагреватели (верх / низ) и их профили коробов. Пустое
// поле нижнего нагревателя — значение берётся у верхнего (подсказка в поле)
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Box, MenuItem, TextField, Typography } from "@mui/material";
import { useCatalog } from "../data/catalog";
import { PropertyEditTable, TABLES_GRID_SX, fieldText } from "./settingsKit";
import { BoxProfileTitle, HEATER_GROUPS, getPath, heaterColumns, pathKey } from "./MachineContent";

// Выбор профиля короба; у нижнего нагревателя пустой выбор — профиль верхнего
function BoxProfileSelect({ label, value, onChange, profiles, allowInherit }) {
    const { t } = useTranslation();
    return (
        <TextField select size="small" label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} fullWidth
            slotProps={{ select: { displayEmpty: allowInherit }, inputLabel: { shrink: true } }}>
            {allowInherit && <MenuItem value=""><em>{t("machine.sameAsTop")}</em></MenuItem>}
            {profiles.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
        </TextField>
    );
}

const PATHS = Object.fromEntries(HEATER_GROUPS.flatMap((g) => g.props.map((p) => [pathKey(p.path), p.path])));

// Записать значение по пути (пустое — удалить ключ; пустой вложенный объект — удалить)
const setPath = (obj, path, v) => {
    const next = { ...(obj || {}) };
    if (path.length === 1) {
        if (v === "") delete next[path[0]];
        else next[path[0]] = v;
        return next;
    }
    const child = setPath(next[path[0]], path.slice(1), v);
    if (Object.keys(child).length) next[path[0]] = child;
    else delete next[path[0]];
    return next;
};

export default function MachineEditContent({ value = {}, onChange }) {
    const { t } = useTranslation();
    const { boxProfiles } = useCatalog({ autoload: false });
    const setField = useCallback((key, v) => onChange({ ...value, [key]: v }), [value, onChange]);
    const setBoxProfile = useCallback((index, id) => {
        const heaters = [value?.heaters?.[0] || {}, value?.heaters?.[1] || {}];
        const next = { ...heaters[index] };
        if (id) next.boxProfileId = id;
        else delete next.boxProfileId;
        heaters[index] = next;
        onChange({ ...value, heaters });
    }, [value, onChange]);

    const setHeater = useCallback((rowKey, column, v) => {
        const heaters = [value?.heaters?.[0] || {}, value?.heaters?.[1] || {}];
        const index = column === "top" ? 0 : 1;
        heaters[index] = setPath(heaters[index], PATHS[rowKey], v);
        onChange({ ...value, heaters });
    }, [value, onChange]);

    const top = value?.heaters?.[0];
    const bottom = value?.heaters?.[1];
    const groupRows = (g) => g.props.map((p) => ({
        key: pathKey(p.path),
        ...fieldText(t, p),
        unit: p.unit,
        step: p.step,
        min: p.min,
        max: p.max,
        values: { top: getPath(top, p.path) ?? "", bottom: getPath(bottom, p.path) ?? "" },
        placeholders: { bottom: getPath(top, p.path) }
    }));
    const generalRows = [
        { key: "rTool", label: t("machine.toolRadius"), hint: t("machine.toolRadiusHint"), unit: "mm", value: value?.rTool ?? "" },
        { key: "kFactor", label: t("machine.kFactor"), hint: t("machine.kFactorHint"), unit: "", value: value?.kFactor ?? "", step: 0.01, max: 0.5 },
        { key: "pidPhaseOffsetSeconds", label: t("machine.phaseOffset"), hint: t("machine.phaseOffsetHint"), unit: "s", value: value?.pidPhaseOffsetSeconds ?? "", min: -1e9 }
    ];

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, width: "100%" }}>
            <TextField
                label={t("machine.name")}
                value={value?.name ?? ""}
                onChange={(e) => setField("name", e.target.value)}
                size="small"
                fullWidth
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={TABLES_GRID_SX}>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                    <BoxProfileTitle />
                    <BoxProfileSelect label={t("machine.top")} value={value?.heaters?.[0]?.boxProfileId} onChange={(id) => setBoxProfile(0, id)} profiles={boxProfiles} />
                    <BoxProfileSelect label={t("machine.bottom")} value={value?.heaters?.[1]?.boxProfileId} onChange={(id) => setBoxProfile(1, id)} profiles={boxProfiles} allowInherit />
                </Box>
                <PropertyEditTable title={t("machine.general")} rows={generalRows} onChange={(key, _c, v) => setField(key, v)} />
                {HEATER_GROUPS.map((g) => (
                    <PropertyEditTable key={g.title} title={t(g.title)} rows={groupRows(g)} columns={heaterColumns(t)} onChange={setHeater} />
                ))}
            </Box>
            <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>{t("machine.emptyNote")}</Typography>
        </Box>
    );
}
