// Справочник материалов (из базы): список слева, свойства выбранного справа (по группам)
import React, { useCallback, useMemo } from "react";
import { Box } from "@mui/material";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem } from "../data/catalog";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";
import { LibraryItemHeader, useLibraryEditing } from "./libraryEditing";

export const MATERIAL_SECTIONS = [
    {
        title: "Thermal",
        props: [
            { key: "density", label: "Density", unit: "kg/m³" },
            { key: "thermalConductivity", label: "Thermal conductivity", unit: "W/(m·K)" },
            { key: "specificHeat", label: "Specific heat", unit: "J/(kg·K)" }
        ]
    },
    {
        title: "Glass transition",
        props: [
            { key: "glassTransitionTemp", label: "Glass transition temp. Tg", unit: "°C" },
            { key: "tgSpecificHeatJumpFactor", label: "Heat capacity jump at Tg", unit: "×", hint: "specific heat above Tg relative to below", step: 0.01 },
            { key: "tgTransitionWidthC", label: "Transition width", unit: "°C", hint: "temperature range of the jump" }
        ]
    },
    {
        title: "Process temperatures",
        props: [
            { key: "minFormingTemp", label: "Min. forming temp.", unit: "°C", hint: "bend zone: full thickness above it" },
            { key: "maxFormingTemp", label: "Max. forming temp.", unit: "°C" },
            { key: "decompositionTemp", label: "Decomposition temp.", unit: "°C", hint: "surface must stay below" }
        ]
    },
    {
        title: "Surface",
        props: [
            { key: "emissivity", label: "Emissivity", unit: "", hint: "0 … 1", step: 0.01, max: 1 },
            { key: "surfaceReflectance", label: "Surface reflectance", unit: "", hint: "0 … 1", step: 0.01, max: 1 }
        ]
    },
    {
        title: "Bending",
        props: [
            { key: "kFactor", label: "K-factor", unit: "", hint: "neutral axis position, 0 … 0.5", step: 0.01, max: 0.5 }
        ]
    }
];

export default function MaterialContent({ value, onChange }) {
    const currentDialog = useSelector(selectCurrentDialog);
    const editing = useLibraryEditing("material", value, onChange);
    const { entries } = editing;
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameCatalogItem(e.item, value)), [entries, value]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog));

    return (
        <LibraryLayout
            title="Materials"
            items={entries}
            isSelected={(e) => sameCatalogItem(e.item, value)}
            onSelect={select}
            getKey={getKey}
            getLabel={(e) => e.item?.name || e.key}
            empty="Select a material from the list"
        >
            {value?.name && (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <LibraryItemHeader name={value.name} editing={editing} />
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 3, rowGap: 1.75, alignItems: "start" }}>
                        {MATERIAL_SECTIONS.map((section) => {
                            const rows = section.props
                                .filter((p) => value?.[p.key] !== undefined && value?.[p.key] !== null)
                                .map((p) => ({ key: p.key, label: p.label, hint: p.hint, unit: p.unit, value: value[p.key] }));
                            return rows.length ? <PropertyTable key={section.title} title={section.title} rows={rows} /> : null;
                        })}
                    </Box>
                </Box>
            )}
        </LibraryLayout>
    );
}
