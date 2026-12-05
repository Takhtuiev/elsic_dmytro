// Редактирование материала: имя и свойства по тем же группам, что в справочнике
import React, { useCallback } from "react";
import { Box, TextField } from "@mui/material";
import { PropertyEditTable } from "./settingsKit";
import { MATERIAL_SECTIONS } from "./MaterialContent";

export default function MaterialEditContent({ value = {}, onChange }) {
    const setName = useCallback((name) => onChange?.({ ...value, name }), [value, onChange]);
    const setProp = useCallback((key, v) => onChange?.({ ...value, [key]: v }), [value, onChange]);

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, width: "100%" }}>
            <TextField
                label="Material name"
                value={value?.name ?? ""}
                onChange={(e) => setName(e.target.value)}
                size="small"
                fullWidth
                placeholder="e.g. Polycarbonate"
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 3, rowGap: 1.75, alignItems: "start" }}>
                {MATERIAL_SECTIONS.map((section) => (
                    <PropertyEditTable
                        key={section.title}
                        title={section.title}
                        rows={section.props.map((p) => ({ key: p.key, label: p.label, hint: p.hint, unit: p.unit, step: p.step, max: p.max, value: value?.[p.key] ?? "" }))}
                        onChange={(key, _c, v) => setProp(key, v)}
                    />
                ))}
            </Box>
        </Box>
    );
}
