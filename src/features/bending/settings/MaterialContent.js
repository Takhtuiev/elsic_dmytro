// Справочник материалов: список слева, свойства выбранного справа (по группам)
import React, { useCallback, useEffect, useMemo } from "react";
import { Box, Button, Typography } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectCurrentDialog, selectLastReturnedData, clearDialogDataReturned } from "../../../app/store/dialogSlice";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";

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

const sameMaterial = (a, b) => a === b || (a?.name != null && a?.name === b?.name);

export default function MaterialContent({ value, materials = {}, onChange }) {
    const dispatch = useDispatch();
    const currentDialog = useSelector(selectCurrentDialog);
    const lastReturnedData = useSelector(selectLastReturnedData);
    const entries = useMemo(() => Object.entries(materials).map(([key, item]) => ({ key, item })), [materials]);
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameMaterial(e.item, value)), [entries, value]);

    useEffect(() => {
        if (lastReturnedData?.dialogType !== "material-edit") return;
        const updated = lastReturnedData?.data?.value;
        if (updated) onChange?.(updated);
        dispatch(clearDialogDataReturned());
    }, [lastReturnedData, onChange, dispatch]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog));

    const handleEdit = () => dispatch(openDialog({ id: "material-edit", dialogType: "material-edit", title: "Edit material", data: { value } }));

    return (
        <LibraryLayout
            title="Materials"
            items={entries}
            isSelected={(e) => sameMaterial(e.item, value)}
            onSelect={select}
            getKey={getKey}
            getLabel={(e) => e.item?.name || e.key}
            empty="Select a material from the list"
        >
            {value?.name && (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                        <Typography noWrap sx={{ fontSize: "1rem", fontWeight: 700, flex: 1, minWidth: 0 }}>{value.name}</Typography>
                        <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={handleEdit} sx={{ textTransform: "none" }}>
                            Edit
                        </Button>
                    </Box>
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
