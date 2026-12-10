// Список сохранённых деталей: поиск и список слева, геометрия выбранной справа. «Open» загружает деталь в расчёт
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, InputAdornment, TextField, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import SearchIcon from "@mui/icons-material/Search";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { deleteCatalogItem, loadCatalog, useCatalog } from "../data/catalog";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";
import { relativeTime } from "../../../shared/auth/format";
import PartSketch from "./PartSketch";

const CONFIRM_MS = 4000;
const SIDE = { left: "L", right: "R" };

export default function PartsContent({ value, onChange }) {
    const currentDialog = useSelector(selectCurrentDialog);
    const catalog = useCatalog();
    const [query, setQuery] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => { loadCatalog({ force: true }).catch(() => {}); }, []);
    useEffect(() => {
        if (!confirmDelete) return undefined;
        const timer = setTimeout(() => setConfirmDelete(false), CONFIRM_MS);
        return () => clearTimeout(timer);
    }, [confirmDelete]);

    const entries = useMemo(() => {
        const q = query.trim().toLowerCase();
        return catalog.parts
            .filter((p) => !q || p.name.toLowerCase().includes(q))
            .map((item) => ({ key: item.id, item }));
    }, [catalog.parts, query]);
    const selected = value?.id ? catalog.parts.find((p) => p.id === value.id) : null;
    const selectedIndex = entries.findIndex((e) => e.item.id === selected?.id);

    const select = useCallback((e) => { setConfirmDelete(false); onChange?.(e.item); }, [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog?.dialogType !== "parts"));

    const remove = async () => {
        if (!confirmDelete) return setConfirmDelete(true);
        setConfirmDelete(false);
        setBusy(true);
        setError(null);
        try {
            await deleteCatalogItem("part", selected.id);
            onChange?.(null);
        } catch (e) {
            setError(e.message || "Request failed");
        } finally {
            setBusy(false);
        }
        return undefined;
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
                            <Typography noWrap sx={{ fontSize: "1rem", fontWeight: 700, flex: 1, minWidth: 0 }}>{selected.name}</Typography>
                            {selected.canEdit && (
                                <Button
                                    size="small"
                                    variant={confirmDelete ? "contained" : "outlined"}
                                    color="error"
                                    startIcon={<DeleteOutlineIcon fontSize="small" />}
                                    onClick={remove}
                                    disabled={busy}
                                    sx={{ textTransform: "none", whiteSpace: "nowrap" }}
                                >
                                    {confirmDelete ? "Delete part?" : "Delete"}
                                </Button>
                            )}
                        </Box>
                        {error && <Alert severity="error" onClose={() => setError(null)} sx={{ py: 0 }}>{error}</Alert>}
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
        </Box>
    );
}
