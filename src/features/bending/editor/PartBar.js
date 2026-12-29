// Деталь расчёта: имя, открыть из списка деталей, новая из текущей, сохранить в базу.
// Деталь в базе — геометрия (толщина, ширина, полки, гибы) и материал. «Save» перезаписывает открытую
// деталь, если её можно менять (автор или право catalog:manage), иначе создаёт новую.
// «New from current» — та же геометрия как новая, ещё не сохранённая деталь с новым именем.
import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, IconButton, InputAdornment, TextField, Tooltip, Typography, useMediaQuery } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircleOutline";
import CircleIcon from "@mui/icons-material/Circle";
import FolderOpenIcon from "@mui/icons-material/FolderOpenOutlined";
import SaveIcon from "@mui/icons-material/SaveOutlined";
import NoteAddIcon from "@mui/icons-material/NoteAddOutlined";
import { TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { createCatalogItem, findPartByName, saveCatalogItem, useCatalog } from "../data/catalog";
import { errorText } from "../../../shared/i18n/errorText";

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

// «Name (copy)», «Name (copy 2)» … на языке интерфейса — первое, которого ещё нет в списке деталей. Прежняя пометка
// снимается на любом из языков
const COPY_MARK = /\s*\((?:copy|Kopie|копія)(?: \d+)?\)$/i;
const copyName = (t, name, taken) => {
    const base = (name || "").trim().replace(COPY_MARK, "") || t("part.fallbackName");
    const word = t("part.copy");
    const used = new Set(taken.map((n) => n.toLowerCase()));
    for (let i = 1; ; i++) {
        const candidate = i === 1 ? `${base} (${word})` : `${base} (${word} ${i})`;
        if (!used.has(candidate.toLowerCase())) return candidate;
    }
};

// Сохранена ли деталь — значком в поле имени: галочка или точка (как у несохранённого файла). Словами — подсказкой:
// при наведении, а на телефоне — по нажатию (палец «уходит» со значка сразу, поэтому она гаснет сама, через 3 с)
const SavedMark = ({ isSaved, text }) => {
    const [isHintOpen, setIsHintOpen] = useState(false);
    const isTouch = useMediaQuery(TOUCH);
    const Icon = isSaved ? CheckCircleIcon : CircleIcon;
    return (
        <Tooltip title={text} open={isHintOpen} onOpen={() => setIsHintOpen(true)} onClose={() => setIsHintOpen(false)} leaveDelay={isTouch ? 3000 : 0} placement="top" disableInteractive>
            <IconButton
                onClick={() => setIsHintOpen(true)}
                sx={{ width: 28, height: 28, p: 0, color: isSaved ? "success.main" : "warning.main", [TOUCH]: { width: TOUCH_SIZE, height: TOUCH_SIZE } }}
            >
                <Icon sx={{ fontSize: isSaved ? "1.25rem" : "0.65rem" }} />
            </IconButton>
        </Tooltip>
    );
};

export default function PartBar({ state, orientation, savedPart, invalidReason, onNameChange, onOpen, onNewFromCurrent, onSaved }) {
    const { t } = useTranslation();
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
    const blocked = invalidReason || (!content.name && t("part.enterName"));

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
            else setError(errorText(e));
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
        const name = copyName(t, content.name, parts.map((p) => p.name));
        return run(() => createCatalogItem("part", { ...content, name }));
    };

    const isDeleted = !savedPart && Boolean(state.part);
    const status = !savedPart ? t(isDeleted ? "part.deleted" : "part.notSaved") : t(dirty ? "part.unsaved" : "part.saved");
    const owner = savedPart && !savedPart.isMine && savedPart.createdBy
        ? `${t("part.by", { name: savedPart.createdBy.name || t("part.anotherUser") })}${canOverwrite ? "" : ` · ${t("part.readOnly")}`}`
        : "";
    // Три действия одной группой: открыть, новая из текущей, сохранить
    const btnSx = { textTransform: "none", py: 0, px: 1, minHeight: 26, minWidth: 0, whiteSpace: "nowrap", [TOUCH]: { minHeight: TOUCH_SIZE } };
    // Open и New — нейтральные (серые): работа со списком деталей. Save — основное действие цветом акцента,
    // отделено от них линией; залито, когда есть что сохранять
    const neutralSx = { ...btnSx, color: "text.secondary", borderColor: "divider", "&:hover": { borderColor: "text.secondary", bgcolor: "action.hover" } };

    // Новая деталь из текущей: геометрия та же, имя новое и выделено — можно сразу ввести своё
    const newFromCurrent = () => {
        setError(null);
        onNewFromCurrent(copyName(t, state.name, parts.map((p) => p.name)));
        setTimeout(() => { nameInput.current?.focus(); nameInput.current?.select(); }, 0);
    };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
            <TextField
                label={t("part.name")}
                size="small"
                fullWidth
                value={state.name ?? ""}
                onChange={(e) => onNameChange(e.target.value)}
                inputRef={nameInput}
                slotProps={{
                    htmlInput: { "data-field": "name", style: { fontWeight: 600 } },
                    input: { sx: { pr: 0.5 }, endAdornment: <InputAdornment position="end" sx={{ ml: 0 }}><SavedMark isSaved={!dirty} text={status} /></InputAdornment> }
                }}
            />
            {/* словами — только то, чего значком не сказать: деталь удалили из списка, деталь чужая */}
            {(isDeleted || owner) && (
                <Typography noWrap title={owner || undefined} sx={{ fontSize: "0.75rem", px: 0.25, color: isDeleted ? "warning.main" : "text.secondary" }}>
                    {isDeleted ? status : owner}
                </Typography>
            )}
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, "& button": { flex: "1 1 auto" }, "& > span": { flex: "1 1 auto", display: "flex" } }}>
                <Tooltip title={t("part.openHint")}>
                    <Button size="small" variant="outlined" color="inherit" startIcon={<FolderOpenIcon fontSize="small" />} onClick={onOpen} sx={neutralSx}>
                        {t("common.open")}
                    </Button>
                </Tooltip>
                <Tooltip title={t("part.newHint")}>
                    <Button size="small" variant="outlined" color="inherit" startIcon={<NoteAddIcon fontSize="small" />} onClick={newFromCurrent} sx={neutralSx}>
                        {t("part.new")}
                    </Button>
                </Tooltip>
                <Box sx={{ alignSelf: "stretch", borderLeft: "1px solid", borderColor: "divider", mx: 0.25 }} />
                <Tooltip title={blocked || (canOverwrite ? t("part.saveChangesHint") : t("part.saveHint"))}>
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
                            {t("common.save")}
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
                        {t(nameTaken.existing.canEdit ? "part.exists" : "part.existsLocked", { name: nameTaken.existing.name })}
                    </Box>
                    <Box sx={{ display: "flex", gap: 1, mt: 0.5, flexWrap: "wrap" }}>
                        {nameTaken.existing.canEdit && (
                            <Button size="small" color="warning" variant="outlined" disabled={busy} onClick={replaceExisting} sx={{ textTransform: "none", py: 0 }}>
                                {t("part.replace")}
                            </Button>
                        )}
                        <Button size="small" color="warning" variant="outlined" disabled={busy} onClick={saveAsCopy} sx={{ textTransform: "none", py: 0 }}>
                            {t("part.saveAs", { name: copyName(t, content.name, parts.map((p) => p.name)) })}
                        </Button>
                    </Box>
                </Alert>
            )}
        </Box>
    );
}
