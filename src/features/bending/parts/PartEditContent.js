// Окно детали: чертёж — тот же, что на странице расчёта, — поворот, название, полки и гибы. Правка — в черновике:
// { name, part, geometry, view, material, machine }. Поля слева, чертёж справа; на телефоне чертёж вверху, а поля листаются под ним
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { Box, Button, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { closeDialog } from "../../../app/store/dialogSlice";
import ConfirmDialog from "../../../shared/ui/ConfirmDialog";
import { errorText } from "../../../shared/i18n/errorText";
import { relativeTime } from "../../../shared/i18n/format";
import { deleteCatalogItem, useCatalog } from "../data/catalog";
import ProfileRow from "../editor/ProfileRow";
import useProfileEditing, { profileOf } from "../editor/useProfileEditing";
import buildProfileGeometry from "../geometry/BuildProfileGeometry";
import { validateProfile } from "../geometry/profileValidation";
import PreviewToolbar from "../preview/PreviewToolbar";
import ProfileDrawing, { DRAWING_HEIGHT } from "../preview/ProfileDrawing";
import { SectionHeader } from "../ui/uiKit";

// Что мешает применить деталь к расчёту и что — сохранить её в базу; null — ничего
export const partProblem = (t, draft) => validateProfile(t, draft.geometry);
export const partSaveProblem = (t, draft) => partProblem(t, draft) ?? (draft.name?.trim() ? null : t("part.enterName"));

const WIDE = "@media (min-width: 52rem)";

export default function PartEditContent({ value, onChange, selectName }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const { parts } = useCatalog({ autoload: false });
    const formRef = useRef(null);
    const nameRef = useRef(null);
    const [activeField, setActiveField] = useState(null); // поле, в котором курсор, — его размер выделен на чертеже

    // Правки подряд, до перерисовки, — каждая от результата предыдущей
    const latest = useRef(null);
    latest.current = { value, onChange };
    const setDraft = useCallback((update) => {
        const next = update(latest.current.value);
        latest.current.value = next;
        latest.current.onChange(next);
    }, []);
    const { updateGeometry, selectBend, makeShelfVertical, verticalShelfIndex, rotate, mirror, addBend, removeBend } = useProfileEditing(setDraft);

    const profile = useMemo(() => profileOf(value), [value]);
    const geometry = useMemo(() => buildProfileGeometry(profile), [profile]);
    const { shelves, bends, thickness } = value.geometry;
    const { rotation, mirrored, bendIndex, bendSide } = value.view;
    const [rotationPreview, setRotationPreview] = useState(null); // поворот, пока тянут ползунок
    const commitRotation = useCallback((angle) => {
        rotate(angle);
        setRotationPreview(null);
    }, [rotate]);

    const saved = value.part ? parts.find((p) => p.id === value.part.id) : null;
    // Новая деталь: имя выделено — можно сразу ввести своё
    useLayoutEffect(() => {
        if (!selectName) return;
        nameRef.current.focus({ preventScroll: true });
        nameRef.current.select();
    }, [selectName]);

    // Клавиатура телефона уменьшила экран — поле с курсором остаётся на виду
    useEffect(() => {
        const visible = window.visualViewport;
        if (!visible) return undefined;
        const keepVisible = () => {
            if (formRef.current?.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: "nearest" });
        };
        visible.addEventListener("resize", keepVisible);
        return () => visible.removeEventListener("resize", keepVisible);
    }, []);

    // Нажали размер на чертеже: курсор сразу в его поле, старое значение выделено
    const focusField = (field) => {
        const input = formRef.current.querySelector(`[data-field="${field}"]`);
        if (!input) return;
        input.focus({ preventScroll: true });
        input.select();
        input.scrollIntoView({ block: "nearest" });
    };

    // Enter — к следующему полю, а не сохранить всё окно
    const handleKeyDown = (e) => {
        if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
        e.preventDefault();
        const inputs = Array.from(formRef.current.querySelectorAll("input"));
        const next = inputs[inputs.indexOf(e.target) + 1];
        if (next) { next.focus(); next.select(); } else e.target.blur();
    };

    // Подтверждение удаления: открыто, идёт запрос, ошибка (в окне подтверждения)
    const [deleting, setDeleting] = useState({ open: false, busy: false, error: null });
    const confirmRemove = async () => {
        setDeleting({ open: true, busy: true, error: null });
        try {
            await deleteCatalogItem("part", saved.id);
            dispatch(closeDialog({ deleted: true }));
        } catch (e) {
            setDeleting({ open: true, busy: false, error: errorText(e) });
        }
    };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", [WIDE]: { display: "grid", gridTemplateColumns: "22rem minmax(0, 1fr)", columnGap: 2.5, alignItems: "start" } }}>
            {/* в окне пошире чертёж с поворотом и зеркалом — справа и стоит на месте, пока листаются поля. На телефоне вверху
                стоит только чертёж (во всю ширину, под него — поля окна); если экран в ширину больше, чем в высоту
                (телефон боком, открыта клавиатура), места на это нет */}
            <Box sx={{ display: "contents", [WIDE]: { display: "block", order: 1, position: "sticky", top: 0, border: "1px solid", borderColor: "divider", borderRadius: 1 } }}>
                <Box
                    sx={{
                        bgcolor: "background.paper",
                        mx: -2, mt: -2.5, borderBottom: "1px solid", borderColor: "divider",
                        "@media (orientation: portrait)": { position: "sticky", top: (theme) => theme.spacing(-2.5), zIndex: 2 },
                        [WIDE]: { m: 0, position: "static" }
                    }}
                >
                    <ProfileDrawing profile={profile} geometry={geometry} rotationPreview={rotationPreview} activeField={activeField} onPressField={focusField} />
                </Box>
                <Box sx={{ mx: -1.25, [WIDE]: { mx: 0 } }}>
                    <PreviewToolbar
                        rotation={rotationPreview ?? rotation}
                        bendIndex={bendIndex}
                        mirrored={mirrored}
                        onRotationChange={setRotationPreview}
                        onRotationCommitted={commitRotation}
                        onMirror={mirror}
                    />
                </Box>
            </Box>

            <Box
                ref={formRef}
                onKeyDown={handleKeyDown}
                onFocus={(e) => setActiveField(e.target.dataset.field ?? null)}
                onBlur={() => setActiveField(null)}
                sx={{
                    minWidth: 0,
                    "& input": { scrollMarginBottom: "8px", "@media (orientation: portrait) and (max-width: 52rem)": { scrollMarginTop: `calc(${DRAWING_HEIGHT} + 12px)` } }
                }}
            >
                <TextField
                    label={t("part.name")}
                    size="small"
                    fullWidth
                    value={value.name ?? ""}
                    onChange={(e) => { const name = e.target.value; setDraft((prev) => ({ ...prev, name })); }}
                    inputRef={nameRef}
                    error={!value.name?.trim()}
                    slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
                    sx={{ mt: 1, [WIDE]: { mt: 0 } }}
                />
                <SectionHeader
                    title={t("profile.title")}
                    sx={{ px: 0 }}
                    action={(
                        <Button size="small" startIcon={<AddIcon fontSize="small" />} onClick={addBend} sx={{ textTransform: "none", py: 0, minHeight: 0, fontSize: "0.78rem" }}>
                            {t("profile.addBend")}
                        </Button>
                    )}
                />
                <Box sx={{ mx: -1 }}>
                    {shelves.map((shelf, index) => (
                        <ProfileRow
                            key={index}
                            shelf={shelf}
                            bend={bends[index]}
                            index={index}
                            thickness={Number(thickness)}
                            bendIndex={bendIndex}
                            bendSide={bendSide}
                            isVertical={verticalShelfIndex === index}
                            onUpdate={updateGeometry}
                            onSelectBend={selectBend}
                            onVerticalShelfChange={makeShelfVertical}
                            onRemoveBend={removeBend}
                            canRemove={bends.length > 1}
                        />
                    ))}
                </Box>
                {saved && (
                    <Box sx={{ mt: 1.5, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                        <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>
                            {t("parts.createdBy", { author: saved.createdBy?.name || t("parts.unknownAuthor"), when: relativeTime(saved.updatedAt) })}
                            {saved.canEdit ? "" : ` · ${t("part.readOnly")}`}
                        </Typography>
                        {saved.canEdit && (
                            <Button
                                size="small"
                                color="error"
                                startIcon={<DeleteOutlineIcon fontSize="small" />}
                                onClick={() => setDeleting({ open: true, busy: false, error: null })}
                                sx={{ textTransform: "none", flexShrink: 0 }}
                            >
                                {t("common.delete")}
                            </Button>
                        )}
                    </Box>
                )}
            </Box>
            {saved && (
                <ConfirmDialog
                    open={deleting.open}
                    title={t("parts.deleteTitle", { name: saved.name })}
                    busy={deleting.busy}
                    error={deleting.error}
                    onConfirm={confirmRemove}
                    onClose={() => setDeleting({ open: false, busy: false, error: null })}
                >
                    {t("parts.deleteText")}
                </ConfirmDialog>
            )}
        </Box>
    );
}
