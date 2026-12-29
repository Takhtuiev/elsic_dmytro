// Выбор материала или станка на месте: записи справочника, последним — окно с их свойствами (там же правка справочника)
import React from "react";
import { useTranslation } from "react-i18next";
import { Divider, ListItemText, Menu, MenuItem } from "@mui/material";
import { NUMERIC_SX } from "../ui/uiKit";
import { sameCatalogItem } from "../data/catalog";

const isSet = (v) => v != null && v !== "" && Number.isFinite(Number(v));

// Главное о записи — вторая строка: у материала диапазон формования, у станка радиус инструмента
export const catalogDetail = (t, kind, item) => {
    if (kind === "material") return isSet(item?.minFormingTemp) ? t("profile.formingRange", { min: item.minFormingTemp, max: item.maxFormingTemp }) : undefined;
    return isSet(item?.rTool) ? t("profile.toolRadius", { r: item.rTool, k: item.kFactor ?? "—" }) : undefined;
};

// kind — "material" | "machine"; anchor — у чего открыто меню (null — закрыто)
export default function CatalogMenu({ kind, anchor, items, value, onSelect, onOpenLibrary, onClose }) {
    const { t } = useTranslation();
    return (
        <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={onClose} slotProps={{ paper: { sx: { minWidth: anchor?.offsetWidth, maxWidth: "calc(100vw - 32px)" } } }}>
            {items.map((item) => {
                const isCurrent = sameCatalogItem(item, value);
                return (
                    <MenuItem key={item.id ?? item.name} dense selected={isCurrent} onClick={() => { if (!isCurrent) onSelect(item); onClose(); }}>
                        <ListItemText
                            primary={item.name}
                            secondary={catalogDetail(t, kind, item)}
                            sx={{ my: 0 }}
                            slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true, sx: { ...NUMERIC_SX, fontSize: "0.75rem", lineHeight: 1.3 } } }}
                        />
                    </MenuItem>
                );
            })}
            <Divider />
            <MenuItem dense sx={{ color: "primary.main" }} onClick={() => { onClose(); onOpenLibrary(); }}>{t("library.properties")}</MenuItem>
        </Menu>
    );
}
