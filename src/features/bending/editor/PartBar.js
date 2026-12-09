// Деталь расчёта: имя, открыть из списка деталей, новая деталь, сохранить в базу.
// Деталь в базе — геометрия (толщина, ширина, полки, гибы) и материал. «Save» перезаписывает открытую
// деталь, если её можно менять (автор или право catalog:manage), иначе создаёт новую; «Save as new» — всегда новую.
import React, { useMemo, useState } from "react";
import { Alert, Box, Button, IconButton, TextField, Tooltip, Typography } from "@mui/material";
import FolderOpenIcon from "@mui/icons-material/FolderOpenOutlined";
import NoteAddIcon from "@mui/icons-material/NoteAddOutlined";
import SaveIcon from "@mui/icons-material/SaveOutlined";
import SaveAsIcon from "@mui/icons-material/SaveAsOutlined";
import { createCatalogItem, saveCatalogItem } from "../data/catalog";
import { NUMERIC_SX } from "../ui/uiKit";

// Содержимое детали для сохранения и сравнения: числа — числами, без служебных полей
export const partContent = ({ name, geometry, material }) => ({
    name: (name ?? "").trim(),
    thickness: Number(geometry.thickness),
    width: Number(geometry.width),
    shelves: geometry.shelves.map((s) => ({ length: Number(s.length), side: s.side })),
    bends: geometry.bends.map((b) => ({ angle: Number(b.angle), direction: b.direction })),
    materialId: material?.id ?? null
});

const sameContent = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default function PartBar({ state, savedPart, invalidReason, summary, onNameChange, onOpen, onNew, onSaved }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const content = useMemo(() => partContent(state), [state]);
    const savedContent = useMemo(() => savedPart && partContent({
        name: savedPart.name,
        geometry: savedPart,
        material: savedPart.materialId ? { id: savedPart.materialId } : null
    }), [savedPart]);
    const dirty = !savedPart || !sameContent(content, savedContent);
    const canOverwrite = Boolean(savedPart?.canEdit);
    const blocked = invalidReason || (!content.name && "Enter a part name");

    const save = async (asNew) => {
        setBusy(true);
        setError(null);
        try {
            const name = asNew && savedPart && content.name.toLowerCase() === savedPart.name.toLowerCase()
                ? `${content.name} (copy)`
                : content.name;
            const payload = { ...content, name };
            const item = !asNew && canOverwrite
                ? await saveCatalogItem("part", { ...payload, id: savedPart.id, version: state.part.version })
                : await createCatalogItem("part", payload);
            onSaved(item);
        } catch (e) {
            setError(e.message || "Request failed");
        } finally {
            setBusy(false);
        }
    };

    const status = !savedPart
        ? (state.part ? "Deleted from the part list" : "Not saved yet")
        : dirty ? "Unsaved changes" : "Saved";
    const owner = savedPart && !savedPart.isMine && savedPart.createdBy
        ? ` · by ${savedPart.createdBy.name || savedPart.createdBy.email}${canOverwrite ? "" : " (read-only)"}`
        : "";
    const iconSx = { p: 0.5 };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <TextField
                    label="Part name"
                    size="small"
                    fullWidth
                    value={state.name ?? ""}
                    onChange={(e) => onNameChange(e.target.value)}
                    slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
                />
                <Tooltip title="Open a saved part">
                    <IconButton size="small" onClick={onOpen} sx={iconSx} aria-label="Open part"><FolderOpenIcon fontSize="small" /></IconButton>
                </Tooltip>
                <Tooltip title="New part">
                    <IconButton size="small" onClick={onNew} sx={iconSx} aria-label="New part"><NoteAddIcon fontSize="small" /></IconButton>
                </Tooltip>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minHeight: 28 }}>
                <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.72rem", color: "text.secondary", flex: 1, minWidth: 0, px: 0.25 }} title={`${summary}${owner}`}>
                    <Box component="span" sx={{ color: dirty ? "warning.main" : "success.main", fontWeight: 600 }}>{status}</Box>
                    {owner} · {summary}
                </Typography>
                <Tooltip title={blocked || (canOverwrite ? "Save changes to this part" : "Save to the part list")}>
                    <span>
                        <Button
                            size="small"
                            variant={dirty ? "contained" : "outlined"}
                            disableElevation
                            startIcon={<SaveIcon fontSize="small" />}
                            disabled={busy || Boolean(blocked) || (!dirty && Boolean(savedPart))}
                            onClick={() => save(false)}
                            sx={{ textTransform: "none", py: 0, minHeight: 26 }}
                        >
                            Save
                        </Button>
                    </span>
                </Tooltip>
                <Tooltip title={blocked || "Save as a new part"}>
                    <span>
                        <IconButton size="small" disabled={busy || Boolean(blocked)} onClick={() => save(true)} sx={iconSx} aria-label="Save as new part">
                            <SaveAsIcon fontSize="small" />
                        </IconButton>
                    </span>
                </Tooltip>
            </Box>
            {error && <Alert severity="error" onClose={() => setError(null)} sx={{ py: 0 }}>{error}</Alert>}
        </Box>
    );
}
