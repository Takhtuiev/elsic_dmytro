// Справочник профилей коробов (из базы): список слева, сечение и параметры выбранного справа
import React, { useCallback, useMemo } from "react";
import { Box, Typography } from "@mui/material";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem } from "../data/catalog";
import { LibraryLayout, PropertyTable, useListKeyboardNav, TABLES_GRID_SX } from "./settingsKit";
import { LibraryItemHeader, useLibraryEditing } from "./libraryEditing";
import BoxProfileSketch from "./BoxProfileSketch";
import { BOX_GROUPS, CONTOUR_HINT } from "./boxProfileFields";

const CONTOUR_COLUMNS = [{ key: "y", label: "y" }, { key: "x", label: "x" }];

export default function BoxProfileContent({ value = {}, onChange }) {
    const currentDialog = useSelector(selectCurrentDialog);
    const editing = useLibraryEditing("box", value, onChange);
    const { entries } = editing;
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameCatalogItem(e.item, value)), [entries, value]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog?.dialogType !== "box"));

    const contourRows = (value?.wallContour || []).map(([y, x], i) => ({
        key: String(i), label: i === 0 ? "1 · lip end" : String(i + 1), unit: "mm", values: { y, x }
    }));
    const groupRows = (g) => g.props.map((p) => ({ key: p.key, label: p.label, hint: p.hint, unit: p.unit, value: value?.[p.key] }));
    const used = value?.machineCount;

    return (
        <LibraryLayout
            title="Box profiles"
            items={entries}
            isSelected={(e) => sameCatalogItem(e.item, value)}
            onSelect={select}
            getKey={getKey}
            getLabel={(e) => e.item?.name || e.key}
            empty="Choose a box profile in the list"
        >
            {value?.name && (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <LibraryItemHeader name={value.name} editing={editing} />
                    {Number.isFinite(used) && (
                        <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>
                            {used === 0 ? "Not used by machines" : `Used by ${used} ${used === 1 ? "machine" : "machines"}`}
                        </Typography>
                    )}
                    <Box sx={TABLES_GRID_SX}>
                        <BoxProfileSketch profile={value} numbered />
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                            {BOX_GROUPS.map((g) => <PropertyTable key={g.title} title={g.title} rows={groupRows(g)} />)}
                        </Box>
                        <Box>
                            <PropertyTable title="Wall contour" rows={contourRows} columns={CONTOUR_COLUMNS} />
                            <Typography sx={{ fontSize: "0.68rem", color: "text.disabled", mt: 0.75 }}>{CONTOUR_HINT}</Typography>
                        </Box>
                    </Box>
                </Box>
            )}
        </LibraryLayout>
    );
}
