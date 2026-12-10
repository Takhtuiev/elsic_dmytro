// Деталь расчёта: имя, открыть из списка деталей, новая из текущей, сохранить в базу.
// Деталь в базе — геометрия (толщина, ширина, полки, гибы) и материал. «Save» перезаписывает открытую
// деталь, если её можно менять (автор или право catalog:manage), иначе создаёт новую.
// «New from current» — та же геометрия как новая, ещё не сохранённая деталь с новым именем.
import React, { useMemo, useRef, useState } from "react";
import { Alert, Box, Button, TextField, Tooltip, Typography } from "@mui/material";
import FolderOpenIcon from "@mui/icons-material/FolderOpenOutlined";
import SaveIcon from "@mui/icons-material/SaveOutlined";
import NoteAddIcon from "@mui/icons-material/NoteAddOutlined";
import { createCatalogItem, saveCatalogItem, useCatalog } from "../data/catalog";

// Содержимое детали для сохранения и сравнения: числа — числами, без служебных полей.
// orientation — ориентация общего вида на экране { rotation (°), mirrored }
export const partContent = ({ name, geometry, material, orientation }) => ({
    name: (name ?? "").trim(),
    thickness: Number(geometry.thickness),
    width: Number(geometry.width),
    shelves: geometry.shelves.map((s) => ({ length: Number(s.length), side: s.side })),
    bends: geometry.bends.map((b) => ({ angle: Number(b.angle), direction: b.direction })),
    materialId: material?.id ?? null,
    rotation: Number(orientation?.rotation) || 0,
    mirrored: Boolean(orientation?.mirrored)
});

const sameContent = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// «Name (copy)», «Name (copy 2)» … — первое, которого ещё нет в списке деталей
const copyName = (name, taken) => {
    const base = (name || "Part").trim().replace(/\s*\(copy(?: \d+)?\)$/i, "") || "Part";
    const used = new Set(taken.map((n) => n.toLowerCase()));
    for (let i = 1; ; i++) {
        const candidate = i === 1 ? `${base} (copy)` : `${base} (copy ${i})`;
        if (!used.has(candidate.toLowerCase())) return candidate;
    }
};

export default function PartBar({ state, orientation, savedPart, invalidReason, onNameChange, onOpen, onNewFromCurrent, onSaved }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const nameInput = useRef(null);
    const { parts } = useCatalog({ autoload: false });

    const content = useMemo(() => partContent({ ...state, orientation }), [state, orientation]);
    const savedContent = useMemo(() => savedPart && partContent({
        name: savedPart.name,
        geometry: savedPart,
        material: savedPart.materialId ? { id: savedPart.materialId } : null,
        orientation: savedPart
    }), [savedPart]);
    const dirty = !savedPart || !sameContent(content, savedContent);
    const canOverwrite = Boolean(savedPart?.canEdit);
    const blocked = invalidReason || (!content.name && "Enter a part name");

    const save = async () => {
        setBusy(true);
        setError(null);
        try {
            const item = canOverwrite
                ? await saveCatalogItem("part", { ...content, id: savedPart.id, version: state.part.version })
                : await createCatalogItem("part", content);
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
        ? `by ${savedPart.createdBy.name || savedPart.createdBy.email}${canOverwrite ? "" : " · read-only"}`
        : "";
    // Три действия одной группой: открыть, новая из текущей, сохранить
    const btnSx = { textTransform: "none", py: 0, px: 1, minHeight: 26, minWidth: 0, whiteSpace: "nowrap" };

    // Новая деталь из текущей: геометрия та же, имя новое и выделено — можно сразу ввести своё
    const newFromCurrent = () => {
        setError(null);
        onNewFromCurrent(copyName(state.name, parts.map((p) => p.name)));
        setTimeout(() => { nameInput.current?.focus(); nameInput.current?.select(); }, 0);
    };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
            <TextField
                label="Part name"
                size="small"
                fullWidth
                value={state.name ?? ""}
                onChange={(e) => onNameChange(e.target.value)}
                inputRef={nameInput}
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                <Typography noWrap sx={{ fontSize: "0.72rem", flex: 1, minWidth: 0, px: 0.25 }} title={owner || undefined}>
                    <Box component="span" sx={{ color: dirty ? "warning.main" : "success.main", fontWeight: 600 }}>{status}</Box>
                    {owner && <Box component="span" sx={{ color: "text.secondary" }}>{` · ${owner}`}</Box>}
                </Typography>
                <Tooltip title="Open a saved part">
                    <Button size="small" variant="outlined" startIcon={<FolderOpenIcon fontSize="small" />} onClick={onOpen} sx={btnSx}>
                        Open
                    </Button>
                </Tooltip>
                <Tooltip title="New part based on the current one: same geometry and material, new name, not saved yet">
                    <Button size="small" variant="outlined" startIcon={<NoteAddIcon fontSize="small" />} onClick={newFromCurrent} sx={btnSx}>
                        New
                    </Button>
                </Tooltip>
                <Tooltip title={blocked || (canOverwrite ? "Save changes to this part" : "Save to the part list")}>
                    <span>
                        <Button
                            size="small"
                            variant={dirty ? "contained" : "outlined"}
                            disableElevation
                            startIcon={<SaveIcon fontSize="small" />}
                            disabled={busy || Boolean(blocked) || (!dirty && Boolean(savedPart))}
                            onClick={save}
                            sx={btnSx}
                        >
                            Save
                        </Button>
                    </span>
                </Tooltip>
            </Box>
            {error && <Alert severity="error" onClose={() => setError(null)} sx={{ py: 0 }}>{error}</Alert>}
        </Box>
    );
}
