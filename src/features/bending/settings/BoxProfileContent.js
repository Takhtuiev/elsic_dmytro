// Справочник профилей коробов (из базы): выбор сверху, под ним сечение и параметры
import React, { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Box, Typography } from "@mui/material";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem } from "../data/catalog";
import { PropertyTable, useListKeyboardNav, TABLES_GRID_SX, fieldText } from "./settingsKit";
import { LibraryPicker, useLibraryEditing } from "./libraryEditing";
import BoxProfileSketch from "./BoxProfileSketch";
import { BOX_GROUPS } from "./boxProfileFields";

const CONTOUR_COLUMNS = [{ key: "y", label: "y" }, { key: "x", label: "x" }];

export default function BoxProfileContent({ value = {}, onChange }) {
    const { t } = useTranslation();
    const currentDialog = useSelector(selectCurrentDialog);
    const editing = useLibraryEditing("box", value, onChange);
    const { entries } = editing;
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameCatalogItem(e.item, value)), [entries, value]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog?.dialogType !== "box"));

    const contourRows = (value?.wallContour || []).map(([y, x], i) => ({
        key: String(i), label: i === 0 ? t("box.lipEnd") : String(i + 1), unit: "mm", values: { y, x }
    }));
    const groupRows = (g) => g.props.map((p) => ({ key: p.key, ...fieldText(t, p), unit: p.unit, value: value?.[p.key] }));
    const used = value?.machineCount;

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <LibraryPicker label={t("box.one")} value={value} selectedIndex={selectedIndex} onSelect={select} editing={editing} />
            {value?.name && (
                <>
                    <Box sx={TABLES_GRID_SX}>
                        <BoxProfileSketch profile={value} numbered />
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                            {BOX_GROUPS.map((g) => <PropertyTable key={g.title} title={t(g.title)} rows={groupRows(g)} />)}
                        </Box>
                        <Box>
                            <PropertyTable title={t("box.contour")} rows={contourRows} columns={CONTOUR_COLUMNS} />
                            <Typography sx={{ fontSize: "0.68rem", color: "text.disabled", mt: 0.75 }}>{t("box.contourHint")}</Typography>
                        </Box>
                    </Box>
                    {Number.isFinite(used) && (
                        <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>
                            {used === 0 ? t("box.notUsed") : t("box.usedBy", { count: used })}
                        </Typography>
                    )}
                </>
            )}
        </Box>
    );
}
