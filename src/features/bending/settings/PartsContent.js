// Список сохранённых деталей: поиск и список слева, геометрия выбранной справа. «Open» загружает деталь в расчёт
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Button, InputAdornment, TextField, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import SearchIcon from "@mui/icons-material/Search";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { deleteCatalogItem, loadCatalog, useCatalog } from "../data/catalog";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";
import { relativeTime } from "../../../shared/auth/format";
import PartSketch from "./PartSketch";
import ConfirmDialog from "../../../shared/ui/ConfirmDialog";

const SIDE = { left: "L", right: "R" };

export default function PartsContent({ value, onChange }) {
    const currentDialog = useSelector(selectCurrentDialog);
    const catalog = useCatalog();
    const [query, setQuery] = useState("");
    // Подтверждение удаления: открыто, идёт запрос, ошибка (в окне подтверждения)
    const [deleting, setDeleting] = useState({ open: false, busy: false, error: null });

    useEffect(() => { loadCatalog({ force: true }).catch(() => {}); }, []);

    const entries = useMemo(() => {
        const q = query.trim().toLowerCase();
        return catalog.parts
            .filter((p) => !q || p.name.toLowerCase().includes(q))
            .map((item) => ({ key: item.id, item }));
    }, [catalog.parts, query]);
    const selected = value?.id ? catalog.parts.find((p) => p.id === value.id) : null;
    const selectedIndex = entries.findIndex((e) => e.item.id === selected?.id);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog?.dialogType !== "parts"));

    const confirmRemove = async () => {
        setDeleting({ open: true, busy: true, error: null });
        try {
            await deleteCatalogItem("part", selected.id);
            setDeleting({ open: false, busy: false, error: null });
            onChange?.(null);
        } catch (e) {
            setDeleting({ open: true, busy: false, error: e.message || "Request failed" });
        }
    };

    const material = selected?.materialId ? catalog.materials.find((m) => m.id === selected.materialId) : null;
    const profileText = selected
        ? selected.shelves.map((s, i) => `${s.length}${SIDE[s.side] ?? ""}${selected.bends[i] ? ` ∠${selected.bends[i].angle}°${SIDE[selected.bends[i].direction] ?? ""}` : ""}`).join("  ")
        : "";
    const author = selected?.createdBy ? (selected.createdBy.name || selected.createdBy.email) : "—";

    return (
        <Box sx={{ display: "flex", flexDirection: "column" }}>
            <Box sx={{ p: 1.25, pb: 0 }}>
                <TextField
                    size="small"
                    fullWidth
                    placeholder="Search parts"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
                />
            </Box>
            <LibraryLayout
                title="Parts"
                items={entries}
                isSelected={(e) => e.item.id === selected?.id}
                onSelect={select}
                getKey={getKey}
                getLabel={(e) => e.item.name}
                getIcon={(e) => <PartSketch part={e.item} compact width={36} height={22} />}
                empty={catalog.parts.length ? "Choose a part in the list" : "No saved parts yet. Use Save next to the part name."}
            >
                {selected && (
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                            <Typography sx={{ fontSize: "1rem", lineHeight: 1.3, fontWeight: 700, flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{selected.name}</Typography>
                            {selected.canEdit && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    startIcon={<DeleteOutlineIcon fontSize="small" />}
                                    onClick={() => setDeleting({ open: true, busy: false, error: null })}
                                    sx={{ textTransform: "none", whiteSpace: "nowrap" }}
                                >
                                    Delete
                                </Button>
                            )}
                        </Box>
                        <PartSketch part={selected} />
                        <PropertyTable
                            title="Part"
                            rows={[
                                { key: "thickness", label: "Thickness", unit: "mm", value: selected.thickness },
                                { key: "width", label: "Part width", unit: "mm", value: selected.width },
                            ]}
                        />
                        <Box>
                            <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", mb: 0.25 }}>Material</Typography>
                            <Typography sx={{ fontSize: "0.8rem", fontWeight: 600, overflowWrap: "anywhere" }}>
                                {material?.name ?? (selected.materialId ? "deleted from the library" : "—")}
                            </Typography>
                        </Box>
                        <Box>
                            <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", mb: 0.5 }}>Profile</Typography>
                            <Typography sx={{ fontFamily: "monospace", fontSize: "0.78rem", wordBreak: "break-word" }}>{profileText}</Typography>
                        </Box>
                        <Typography sx={{ fontSize: "0.7rem", color: "text.disabled" }}>
                            Created by {author} · updated {relativeTime(selected.updatedAt)}{selected.canEdit ? "" : " · read-only"}
                        </Typography>
                    </Box>
                )}
            </LibraryLayout>
            {selected && (
                <ConfirmDialog
                    open={deleting.open}
                    title={`Delete part “${selected.name}”?`}
                    busy={deleting.busy}
                    error={deleting.error}
                    onConfirm={confirmRemove}
                    onClose={() => setDeleting({ open: false, busy: false, error: null })}
                >
                    It will be removed from the part list for all users.
                </ConfirmDialog>
            )}
        </Box>
    );
}
