// Редактирование станка: имя, общие параметры, нагреватели (верх / низ) и их профили коробов. Пустое
// поле нижнего нагревателя — значение берётся у верхнего (подсказка в поле)
import React, { useCallback } from "react";
import { Box, MenuItem, TextField, Typography } from "@mui/material";
import { useCatalog } from "../data/catalog";
import { PropertyEditTable, TABLES_GRID_SX } from "./settingsKit";
import { HEATER_COLUMNS, HEATER_GROUPS, getPath, pathKey } from "./MachineContent";

// Выбор профиля короба; у нижнего нагревателя пустой выбор — профиль верхнего
function BoxProfileSelect({ label, value, onChange, profiles, allowInherit }) {
    return (
        <TextField select size="small" label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} fullWidth
            slotProps={{ select: { displayEmpty: allowInherit }, inputLabel: { shrink: true } }}>
            {allowInherit && <MenuItem value=""><em>Same as top</em></MenuItem>}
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
        label: p.label,
        hint: p.hint,
        unit: p.unit,
        step: p.step,
        min: p.min,
        max: p.max,
        values: { top: getPath(top, p.path) ?? "", bottom: getPath(bottom, p.path) ?? "" },
        placeholders: { bottom: getPath(top, p.path) }
    }));
    const generalRows = [
        { key: "rTool", label: "Tool radius", hint: "inner bend radius", unit: "mm", value: value?.rTool ?? "" },
        { key: "pidPhaseOffsetSeconds", label: "Regulator phase offset", hint: "shifts both regulator cycles", unit: "s", value: value?.pidPhaseOffsetSeconds ?? "", min: -1e9 }
    ];

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, width: "100%" }}>
            <TextField
                label="Machine name"
                value={value?.name ?? ""}
                onChange={(e) => setField("name", e.target.value)}
                size="small"
                fullWidth
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={TABLES_GRID_SX}>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                    <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", pb: 0.35, borderBottom: "1px solid", borderColor: "text.disabled" }}>
                        Box profile
                    </Typography>
                    <BoxProfileSelect label="Top" value={value?.heaters?.[0]?.boxProfileId} onChange={(id) => setBoxProfile(0, id)} profiles={boxProfiles} />
                    <BoxProfileSelect label="Bottom" value={value?.heaters?.[1]?.boxProfileId} onChange={(id) => setBoxProfile(1, id)} profiles={boxProfiles} allowInherit />
                </Box>
                <PropertyEditTable title="General" rows={generalRows} onChange={(key, _c, v) => setField(key, v)} />
                {HEATER_GROUPS.map((g) => (
                    <PropertyEditTable key={g.title} title={g.title} rows={groupRows(g)} columns={HEATER_COLUMNS} onChange={setHeater} />
                ))}
            </Box>
            <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>Empty bottom field — the value of the top heater is used.</Typography>
        </Box>
    );
}
