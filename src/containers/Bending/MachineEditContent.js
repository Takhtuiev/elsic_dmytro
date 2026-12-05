// Редактирование станка: имя, общие параметры, нагреватели (верх / низ). Пустое поле нижнего
// нагревателя — значение берётся у верхнего (подсказка в поле)
import React, { useCallback } from "react";
import { Box, TextField, Typography } from "@mui/material";
import { PropertyEditTable } from "./settingsKit";
import { HEATER_COLUMNS, HEATER_GROUPS, getPath, pathKey } from "./MachineContent";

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
    const setField = useCallback((key, v) => onChange({ ...value, [key]: v }), [value, onChange]);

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
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 3, rowGap: 1.75, alignItems: "start" }}>
                <PropertyEditTable title="General" rows={generalRows} onChange={(key, _c, v) => setField(key, v)} />
                {HEATER_GROUPS.map((g) => (
                    <PropertyEditTable key={g.title} title={g.title} rows={groupRows(g)} columns={HEATER_COLUMNS} onChange={setHeater} />
                ))}
            </Box>
            <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>Empty bottom field — the value of the top heater is used.</Typography>
        </Box>
    );
}
