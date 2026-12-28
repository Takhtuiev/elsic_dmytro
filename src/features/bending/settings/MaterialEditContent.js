// Редактирование материала: имя и свойства по тем же группам, что в справочнике
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Box, TextField } from "@mui/material";
import { PropertyEditTable, TABLES_GRID_SX, fieldText } from "./settingsKit";
import { MATERIAL_SECTIONS } from "./MaterialContent";

export default function MaterialEditContent({ value = {}, onChange }) {
    const { t } = useTranslation();
    const setName = useCallback((name) => onChange?.({ ...value, name }), [value, onChange]);
    const setProp = useCallback((key, v) => onChange?.({ ...value, [key]: v }), [value, onChange]);

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, width: "100%" }}>
            <TextField
                label={t("material.name")}
                value={value?.name ?? ""}
                onChange={(e) => setName(e.target.value)}
                size="small"
                fullWidth
                placeholder={t("material.example")}
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={TABLES_GRID_SX}>
                {MATERIAL_SECTIONS.map((section) => (
                    <PropertyEditTable
                        key={section.title}
                        title={t(section.title)}
                        rows={section.props.map((p) => ({ key: p.key, ...fieldText(t, p), unit: p.unit, step: p.step, max: p.max, value: value?.[p.key] ?? "" }))}
                        onChange={(key, _c, v) => setProp(key, v)}
                    />
                ))}
            </Box>
        </Box>
    );
}
