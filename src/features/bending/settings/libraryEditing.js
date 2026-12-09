// Общее для окон справочников материалов и станков: список из базы, правка, новая запись, удаление.
// Править может только пользователь с правом catalog:manage; «Save» в окне правки сразу пишет в базу.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditIcon from "@mui/icons-material/Edit";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectLastReturnedData, clearDialogDataReturned } from "../../../app/store/dialogSlice";
import {
    createCatalogItem, deleteCatalogItem, loadCatalog, sameCatalogItem, saveCatalogItem, useCatalog
} from "../data/catalog";

const LIST = { material: "materials", machine: "machines" };
const TITLE = { material: "material", machine: "machine" };
const CONFIRM_MS = 4000;

export function useLibraryEditing(kind, value, onChange) {
    const dispatch = useDispatch();
    const catalog = useCatalog();
    const lastReturnedData = useSelector(selectLastReturnedData);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const items = catalog[LIST[kind]];
    const entries = useMemo(() => items.map((item) => ({ key: item.id, item })), [items]);
    const libraryItem = useMemo(() => items.find((item) => sameCatalogItem(item, value)) || null, [items, value]);
    const canManage = catalog.canManage;

    // Окно справочника открыто — свежие данные (кто-то мог поменять справочник)
    useEffect(() => { loadCatalog({ force: true }).catch(() => {}); }, []);

    useEffect(() => {
        if (!confirmDelete) return undefined;
        const timer = setTimeout(() => setConfirmDelete(false), CONFIRM_MS);
        return () => clearTimeout(timer);
    }, [confirmDelete]);

    const run = useCallback(async (action) => {
        setBusy(true);
        setError(null);
        try {
            return await action();
        } catch (e) {
            setError(e.message || "Request failed");
            return null;
        } finally {
            setBusy(false);
        }
    }, []);

    // Результат окна правки / новой записи
    useEffect(() => {
        const type = lastReturnedData?.dialogType;
        if (type !== `${kind}-edit` && type !== `${kind}-new`) return;
        const updated = lastReturnedData?.data?.value;
        dispatch(clearDialogDataReturned());
        if (!updated) return;
        const save = type === `${kind}-new` || !updated.id
            ? () => createCatalogItem(kind, updated)
            : () => saveCatalogItem(kind, updated);
        run(save).then((saved) => saved && onChange?.(saved));
    }, [lastReturnedData, kind, onChange, dispatch, run]);

    // Выбранная запись устарела (её сохранили позже) — показать актуальную
    useEffect(() => {
        if (libraryItem && libraryItem.version !== value?.version) onChange?.(libraryItem);
    }, [libraryItem, value?.version, onChange]);

    // Правка начинается с записи справочника (с её версией), а не с копии в расчёте
    const edit = () => dispatch(openDialog({
        id: `${kind}-edit`, dialogType: `${kind}-edit`, title: `Edit ${TITLE[kind]}`, data: { value: libraryItem }
    }));
    const createCopy = () => dispatch(openDialog({
        id: `${kind}-new`,
        dialogType: `${kind}-new`,
        title: `New ${TITLE[kind]}`,
        data: { value: { ...(libraryItem || value), id: undefined, version: undefined, name: value?.name ? `${value.name} (copy)` : "" } }
    }));
    const remove = () => {
        if (!confirmDelete) return setConfirmDelete(true);
        setConfirmDelete(false);
        const id = libraryItem.id;
        return run(() => deleteCatalogItem(kind, id)).then((ok) => {
            if (ok === null) return;
            const next = items.find((item) => item.id !== id);
            if (next) onChange?.(next);
        });
    };

    return {
        entries,
        canManage,
        busy,
        error,
        clearError: () => setError(null),
        libraryItem,
        confirmDelete,
        actions: { edit, createCopy, remove }
    };
}

// Заголовок карточки: имя и действия (только с правом правки), под ним — ошибка сохранения
export function LibraryItemHeader({ name, editing }) {
    const { canManage, busy, error, clearError, libraryItem, confirmDelete, actions } = editing;
    const btn = { textTransform: "none", whiteSpace: "nowrap" };
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <Typography noWrap sx={{ fontSize: "1rem", fontWeight: 700, flex: 1, minWidth: 120 }}>{name}</Typography>
                {canManage && libraryItem && (
                    <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={actions.edit} disabled={busy} sx={btn}>
                        Edit
                    </Button>
                )}
                {canManage && (
                    <Button size="small" variant="outlined" startIcon={<AddIcon fontSize="small" />} onClick={actions.createCopy} disabled={busy} sx={btn}>
                        Copy as new
                    </Button>
                )}
                {canManage && libraryItem && (
                    <Button
                        size="small"
                        variant={confirmDelete ? "contained" : "outlined"}
                        color="error"
                        startIcon={<DeleteOutlineIcon fontSize="small" />}
                        onClick={actions.remove}
                        disabled={busy}
                        sx={btn}
                    >
                        {confirmDelete ? "Delete from library?" : "Delete"}
                    </Button>
                )}
            </Box>
            {error && <Alert severity="error" onClose={clearError} sx={{ py: 0 }}>{error}</Alert>}
        </Box>
    );
}
