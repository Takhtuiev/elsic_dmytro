// Справочник материалов (из базы): выбор сверху, под ним свойства по группам — на тех же местах, что в окне правки
import React, { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "@mui/material";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem } from "../data/catalog";
import { PropertyTable, useListKeyboardNav, TABLES_GRID_SX, fieldText } from "./settingsKit";
import { LibraryPicker, useLibraryEditing } from "./libraryEditing";

export const MATERIAL_SECTIONS = [
    {
        title: "material.thermal",
        props: [
            { key: "density", label: "material.density", unit: "kg/m³" },
            { key: "thermalConductivity", label: "material.conductivity", unit: "W/(m·K)" },
            { key: "specificHeat", label: "material.specificHeat", unit: "J/(kg·K)" }
        ]
    },
    {
        title: "material.glass",
        props: [
            { key: "glassTransitionTemp", label: "material.tg", unit: "°C" },
            { key: "tgSpecificHeatJumpFactor", label: "material.jump", unit: "×", hint: "material.jumpHint", step: 0.01 },
            { key: "tgTransitionWidthC", label: "material.transition", unit: "°C", hint: "material.transitionHint" }
        ]
    },
    {
        title: "material.process",
        props: [
            { key: "minFormingTemp", label: "material.minForming", unit: "°C", hint: "material.minFormingHint" },
            { key: "maxFormingTemp", label: "material.maxForming", unit: "°C" },
            { key: "decompositionTemp", label: "material.decomposition", unit: "°C", hint: "material.decompositionHint" }
        ]
    },
    {
        title: "material.surface",
        props: [
            { key: "emissivity", label: "material.emissivity", unit: "", hint: "material.range01", step: 0.01, max: 1 },
            { key: "surfaceReflectance", label: "material.reflectance", unit: "", hint: "material.range01", step: 0.01, max: 1 }
        ]
    }
];

export default function MaterialContent({ value, onChange }) {
    const { t } = useTranslation();
    const currentDialog = useSelector(selectCurrentDialog);
    const editing = useLibraryEditing("material", value, onChange);
    const { entries } = editing;
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameCatalogItem(e.item, value)), [entries, value]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog));

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <LibraryPicker label={t("material.title")} value={value} selectedIndex={selectedIndex} onSelect={select} editing={editing} />
            {value?.name && (
                <>
                    <Box sx={TABLES_GRID_SX}>
                        {MATERIAL_SECTIONS.map((section) => {
                            // незаданное свойство — прочерк: строки стоят там же, где в окне правки
                            const rows = section.props.map((p) => ({ key: p.key, ...fieldText(t, p), unit: p.unit, value: value?.[p.key] }));
                            return <PropertyTable key={section.title} title={t(section.title)} rows={rows} />;
                        })}
                    </Box>
                </>
            )}
        </Box>
    );
}
