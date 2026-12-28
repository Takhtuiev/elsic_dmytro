// Общее для окон справочников материалов, станков и профилей коробов: список из базы, правка, новая запись, удаление.
// Править может только пользователь с правом catalog:manage; «Save» в окне правки сразу пишет в базу.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, MenuItem, TextField } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditIcon from "@mui/icons-material/Edit";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectLastReturnedData, clearDialogDataReturned } from "../../../app/store/dialogSlice";
import {
    createCatalogItem, deleteCatalogItem, loadCatalog, sameCatalogItem, saveCatalogItem, useCatalog
} from "../data/catalog";
import ConfirmDialog from "../../../shared/ui/ConfirmDialog";
import { errorText } from "../../../shared/i18n/errorText";

const LIST = { material: "materials", machine: "machines", box: "boxProfiles" };
// ключи словаря для заголовков окон
const TITLES = {
    material: { edit: "library.editMaterial", new: "library.newMaterial", delete: "library.deleteMaterial" },
    machine: { edit: "library.editMachine", new: "library.newMachine", delete: "library.deleteMachine" },
    box: { edit: "library.editBox", new: "library.newBox", delete: "library.deleteBox" }
};

export function useLibraryEditing(kind, value, onChange) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const catalog = useCatalog();
    const lastReturnedData = useSelector(selectLastReturnedData);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    // Подтверждение удаления: открыто, идёт запрос, ошибка (показывается в окне подтверждения)
    const [deleting, setDeleting] = useState({ open: false, busy: false, error: null });

    const items = catalog[LIST[kind]];
    const entries = useMemo(() => items.map((item) => ({ key: item.id, item })), [items]);
    const libraryItem = useMemo(() => items.find((item) => sameCatalogItem(item, value)) || null, [items, value]);
    const canManage = catalog.canManage;

    // Окно справочника открыто — свежие данные (кто-то мог поменять справочник)
    useEffect(() => { loadCatalog({ force: true }).catch(() => {}); }, []);

    const run = useCallback(async (action) => {
        setBusy(true);
        setError(null);
        try {
            return await action();
        } catch (e) {
            setError(errorText(e));
            return null;
        } finally {
            setBusy(false);
        }
    }, []);

    // Результат окна правки / новой записи. Обрабатывается один раз: окно справочника после закрытия
    // окна правки монтируется заново, и эффект при монтировании может сработать повторно (StrictMode) —
    // второе сохранение той же версии получило бы отказ «запись изменена»
    const handledResult = useRef(null);
    useEffect(() => {
        const type = lastReturnedData?.dialogType;
        if (type !== `${kind}-edit` && type !== `${kind}-new`) return;
        if (handledResult.current === lastReturnedData) return;
        handledResult.current = lastReturnedData;
        const updated = lastReturnedData?.data?.value;
        dispatch(clearDialogDataReturned());
        if (!updated) return;
        const save = type === `${kind}-new` || !updated.id
            ? () => createCatalogItem(kind, updated)
            : () => saveCatalogItem(kind, updated);
        run(save).then((saved) => saved && onChange?.(saved));
    }, [lastReturnedData, kind, onChange, dispatch, run]);

    // Выбранная запись устарела (её сохранили позже) — показать актуальную. Только более новую: список
    // справочника может прийти позже собственного сохранения
    useEffect(() => {
        if (libraryItem && !(libraryItem.version <= value?.version)) onChange?.(libraryItem);
    }, [libraryItem, value?.version, onChange]);

    // Правка начинается с записи справочника (с её версией), а не с копии в расчёте
    const edit = () => dispatch(openDialog({
        id: `${kind}-edit`, dialogType: `${kind}-edit`, title: t(TITLES[kind].edit), data: { value: libraryItem }
    }));
    const createCopy = () => dispatch(openDialog({
        id: `${kind}-new`,
        dialogType: `${kind}-new`,
        title: t(TITLES[kind].new),
        data: { value: { ...(libraryItem || value), id: undefined, version: undefined, name: value?.name ? `${value.name} (${t("part.copy")})` : "" } }
    }));
    const remove = () => setDeleting({ open: true, busy: false, error: null });
    const cancelRemove = () => setDeleting({ open: false, busy: false, error: null });
    const confirmRemove = async () => {
        const id = libraryItem.id;
        setDeleting({ open: true, busy: true, error: null });
        try {
            await deleteCatalogItem(kind, id);
            setDeleting({ open: false, busy: false, error: null });
            const next = items.find((item) => item.id !== id);
            if (next) onChange?.(next);
        } catch (e) {
            setDeleting({ open: true, busy: false, error: errorText(e) });
        }
    };
    // Последствия удаления: материал — у скольких сохранённых деталей он пропадёт; профиль короба —
    // сколько станков на него ссылается (такой не удаляется). Считает сервер
    const usedByParts = kind === "material" ? (libraryItem?.partCount ?? 0) : 0;
    const usedByMachines = kind === "box" ? (libraryItem?.machineCount ?? 0) : 0;

    return {
        entries,
        canManage,
        busy,
        error,
        clearError: () => setError(null),
        libraryItem,
        kind,
        deleting,
        usedByParts,
        usedByMachines,
        actions: { edit, createCopy, remove, cancelRemove, confirmRemove }
    };
}

// Выбор из справочника — на месте поля названия в окне правки, рядом действия (только с правом правки),
// под ними — ошибка сохранения. На телефоне действия переходят под поле
export function LibraryPicker({ label, value, selectedIndex, onSelect, editing }) {
    const { t } = useTranslation();
    const { entries, canManage, busy, error, clearError, libraryItem, kind, deleting, usedByParts, usedByMachines, actions } = editing;
    const btn = { textTransform: "none", whiteSpace: "nowrap" };
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <TextField
                    select
                    size="small"
                    label={label}
                    value={selectedIndex >= 0 ? entries[selectedIndex].key : ""}
                    onChange={(e) => {
                        const entry = entries.find((x) => x.key === e.target.value);
                        if (entry) onSelect(entry);
                    }}
                    sx={{ flex: { xs: "1 1 100%", sm: "1 1 0" }, minWidth: 0 }}
                    slotProps={{
                        inputLabel: { shrink: true },
                        select: {
                            displayEmpty: true,
                            // элемента может уже не быть в справочнике — показываем его имя
                            renderValue: () => value?.name || t("common.choose"),
                            sx: { fontWeight: 600 }
                        }
                    }}
                >
                    {entries.map((e) => <MenuItem key={e.key} value={e.key}>{e.item?.name || e.key}</MenuItem>)}
                </TextField>
                {canManage && libraryItem && (
                    <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={actions.edit} disabled={busy} sx={btn}>
                        {t("common.edit")}
                    </Button>
                )}
                {canManage && (
                    <Button size="small" variant="outlined" startIcon={<AddIcon fontSize="small" />} onClick={actions.createCopy} disabled={busy} sx={btn}>
                        {t("library.copyAsNew")}
                    </Button>
                )}
                {canManage && libraryItem && (
                    <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<DeleteOutlineIcon fontSize="small" />}
                        onClick={actions.remove}
                        disabled={busy}
                        sx={btn}
                    >
                        {t("common.delete")}
                    </Button>
                )}
            </Box>
            {error && <Alert severity="error" onClose={clearError} sx={{ py: 0 }}>{error}</Alert>}
            {libraryItem && (
                <ConfirmDialog
                    open={deleting.open}
                    title={t(TITLES[kind].delete, { name: libraryItem.name })}
                    busy={deleting.busy}
                    error={deleting.error}
                    onConfirm={actions.confirmRemove}
                    onClose={actions.cancelRemove}
                >
                    {t("library.deleteText")}
                    {usedByParts > 0 && ` ${t("library.usedByParts", { count: usedByParts })}`}
                    {usedByMachines > 0 && ` ${t("library.usedByMachines", { count: usedByMachines })}`}
                </ConfirmDialog>
            )}
        </Box>
    );
}
