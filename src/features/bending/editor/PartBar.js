// Деталь расчёта: имя, открыть из списка деталей, новая из текущей, сохранить в базу.
// Деталь в базе — геометрия (толщина, ширина, полки, гибы) и материал. «Save» перезаписывает открытую
// деталь, если её можно менять (автор или право catalog:manage), иначе создаёт новую.
// «New from current» — та же геометрия как новая, ещё не сохранённая деталь с новым именем.
import React, { useMemo, useRef, useState } from "react";
import { Alert, Box, Button, TextField, Tooltip, Typography } from "@mui/material";
import FolderOpenIcon from "@mui/icons-material/FolderOpenOutlined";
import SaveIcon from "@mui/icons-material/SaveOutlined";
import NoteAddIcon from "@mui/icons-material/NoteAddOutlined";
import { TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { createCatalogItem, findPartByName, saveCatalogItem, useCatalog } from "../data/catalog";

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
    // Новая деталь с именем, которое уже занято: { existing } — предложить заменить её или сохранить копией
    const [nameTaken, setNameTaken] = useState(null);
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

    const run = async (action) => {
        setBusy(true);
        setError(null);
        setNameTaken(null);
        try {
            onSaved(await action());
        } catch (e) {
            // Какая деталь заняла имя — спросить сервер (в этой вкладке загружены не все детали)
            const found = e.code === "name_taken" ? await findPartByName(content.name).catch(() => null) : null;
            const existing = found && found.id !== savedPart?.id ? found : null;
            if (existing) setNameTaken({ existing });
            else setError(e.message || "Request failed");
        } finally {
            setBusy(false);
        }
    };

    const save = () => run(() => (canOverwrite
        ? saveCatalogItem("part", { ...content, id: savedPart.id, version: state.part.version })
        : createCatalogItem("part", content)));
    // Заменить деталь с тем же именем текущей геометрией (если её можно менять)
    const replaceExisting = () => {
        const { existing } = nameTaken;
        return run(() => saveCatalogItem("part", { ...content, name: existing.name, id: existing.id, version: existing.version }));
    };
    const saveAsCopy = () => {
        const name = copyName(content.name, parts.map((p) => p.name));
        return run(() => createCatalogItem("part", { ...content, name }));
    };

    const status = !savedPart
        ? (state.part ? "Deleted from the part list" : "Not saved yet")
        : dirty ? "Unsaved" : "Saved";
    const owner = savedPart && !savedPart.isMine && savedPart.createdBy
        ? `by ${savedPart.createdBy.name || "another user"}${canOverwrite ? "" : " · read-only"}`
        : "";
    // Три действия одной группой: открыть, новая из текущей, сохранить
    const btnSx = { textTransform: "none", py: 0, px: 1, minHeight: 26, minWidth: 0, whiteSpace: "nowrap", [TOUCH]: { minHeight: TOUCH_SIZE } };
    // Open и New — нейтральные (серые): работа со списком деталей. Save — основное действие цветом акцента,
    // отделено от них линией; залито, когда есть что сохранять
    const neutralSx = { ...btnSx, color: "text.secondary", borderColor: "divider", "&:hover": { borderColor: "text.secondary", bgcolor: "action.hover" } };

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
                slotProps={{ htmlInput: { "data-field": "name", style: { fontWeight: 600 } } }}
            />
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                <Typography noWrap sx={{ fontSize: "0.75rem", flex: 1, minWidth: 0, px: 0.25 }} title={owner || undefined}>
                    <Box component="span" sx={{ color: dirty ? "warning.main" : "success.main", fontWeight: 600 }}>{status}</Box>
                    {owner && <Box component="span" sx={{ color: "text.secondary" }}>{` · ${owner}`}</Box>}
                </Typography>
                <Tooltip title="Open a saved part">
                    <Button size="small" variant="outlined" color="inherit" startIcon={<FolderOpenIcon fontSize="small" />} onClick={onOpen} sx={neutralSx}>
                        Open
                    </Button>
                </Tooltip>
                <Tooltip title="New part based on the current one: same geometry and material, new name, not saved yet">
                    <Button size="small" variant="outlined" color="inherit" startIcon={<NoteAddIcon fontSize="small" />} onClick={newFromCurrent} sx={neutralSx}>
                        New
                    </Button>
                </Tooltip>
                <Box sx={{ alignSelf: "stretch", borderLeft: "1px solid", borderColor: "divider", mx: 0.25 }} />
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
            {nameTaken && (
                <Alert
                    severity="warning"
                    onClose={() => setNameTaken(null)}
                    sx={{ py: 0, "& .MuiAlert-message": { width: "100%" } }}
                >
                    <Box sx={{ fontSize: "0.78rem" }}>
                        A part named “{nameTaken.existing.name}” already exists
                        {nameTaken.existing.canEdit ? "." : " and you cannot change it."}
                    </Box>
                    <Box sx={{ display: "flex", gap: 1, mt: 0.5, flexWrap: "wrap" }}>
                        {nameTaken.existing.canEdit && (
                            <Button size="small" color="warning" variant="outlined" disabled={busy} onClick={replaceExisting} sx={{ textTransform: "none", py: 0 }}>
                                Replace it
                            </Button>
                        )}
                        <Button size="small" color="warning" variant="outlined" disabled={busy} onClick={saveAsCopy} sx={{ textTransform: "none", py: 0 }}>
                            Save as “{copyName(content.name, parts.map((p) => p.name))}”
                        </Button>
                    </Box>
                </Alert>
            )}
        </Box>
    );
}
