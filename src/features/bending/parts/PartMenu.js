// Выбор детали на месте: сохранённые детали с поиском, под ними — сохранить изменённую, изменить открытую, новая.
// Детали приходят с сервера порциями (по PAGE) с поиском по имени на сервере; «Show more» — следующая порция
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, CircularProgress, Divider, InputAdornment, ListItemIcon, ListItemText, MenuItem, MenuList, Popover, TextField, Typography, useMediaQuery } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/EditOutlined";
import SaveIcon from "@mui/icons-material/SaveOutlined";
import SearchIcon from "@mui/icons-material/Search";
import { fetchParts, useCatalog } from "../data/catalog";
import { errorText } from "../../../shared/i18n/errorText";
import { formatNumber } from "../../../shared/i18n/format";
import { NUMERIC_SX, TOUCH } from "../ui/uiKit";
import PartSketch from "./PartSketch";

const PAGE = 50;
const SEARCH_DELAY_MS = 250;   // поиск — когда пользователь перестал печатать

const ACTION_SX = { color: "primary.main", "& .MuiListItemIcon-root": { color: "inherit", minWidth: 32 } };
const Action = ({ icon: Icon, children, ...props }) => (
    <MenuItem dense {...props} sx={ACTION_SX}><ListItemIcon><Icon fontSize="small" /></ListItemIcon>{children}</MenuItem>
);

function PartList({ currentId, onSelect }) {
    const { t } = useTranslation();
    const { parts } = useCatalog({ autoload: false });
    const isTouch = useMediaQuery(TOUCH, { noSsr: true });
    const [query, setQuery] = useState("");
    // Найденные детали (по порядку сервера), есть ли ещё, загрузка, ошибка
    const [found, setFound] = useState({ ids: [], hasMore: false, loading: true, error: null });
    const requestId = useRef(0);

    // Порция деталей; append — добавить к уже показанным. Ответ на устаревший запрос (пользователь уже ввёл
    // другой текст) отбрасывается
    const load = useCallback(async (q, offset, append) => {
        const id = ++requestId.current;
        setFound((prev) => ({ ...prev, loading: true, error: null }));
        try {
            const page = await fetchParts({ q, offset, limit: PAGE });
            if (id !== requestId.current) return;
            const ids = page.parts.map((p) => p.id);
            setFound((prev) => ({ ids: append ? [...prev.ids, ...ids] : ids, hasMore: page.hasMore, loading: false, error: null }));
        } catch (e) {
            if (id === requestId.current) setFound((prev) => ({ ...prev, loading: false, error: errorText(e) }));
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => load(query.trim(), 0, false), query ? SEARCH_DELAY_MS : 0);
        return () => clearTimeout(timer);
    }, [query, load]);

    // Показанные детали — актуальные из кэша (после сохранения или удаления в этой вкладке)
    const items = useMemo(() => {
        const byId = new Map(parts.map((p) => [p.id, p]));
        return found.ids.map((id) => byId.get(id)).filter(Boolean);
    }, [found.ids, parts]);
    const noteSx = { px: 2, py: 0.75, fontSize: "0.8rem", color: "text.secondary" };

    return (
        <>
            <Box sx={{ p: 1, pb: 0.5 }}>
                {/* на телефоне курсор сам не ставится: клавиатура закрыла бы список */}
                <TextField
                    size="small"
                    fullWidth
                    autoFocus={!isTouch}
                    placeholder={t("parts.search")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
                />
            </Box>
            <MenuList dense sx={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", py: 0.5 }}>
                {items.map((part) => (
                    <MenuItem key={part.id} dense selected={part.id === currentId} onClick={() => onSelect(part)}>
                        <ListItemIcon sx={{ minWidth: 46 }}><PartSketch part={part} width={36} height={24} /></ListItemIcon>
                        <ListItemText
                            primary={part.name}
                            secondary={`${formatNumber(part.thickness)} × ${formatNumber(part.width)} ${t("units.mm")}`}
                            sx={{ my: 0 }}
                            slotProps={{ primary: { noWrap: true, title: part.name }, secondary: { noWrap: true, sx: { ...NUMERIC_SX, fontSize: "0.75rem", lineHeight: 1.3 } } }}
                        />
                    </MenuItem>
                ))}
                {(found.hasMore || found.error) && !found.loading && (
                    <MenuItem dense sx={{ color: "primary.main" }} onClick={() => load(query.trim(), found.error ? 0 : found.ids.length, !found.error)}>
                        {found.error ? t("common.tryAgain") : t("common.showMore")}
                    </MenuItem>
                )}
            </MenuList>
            {found.loading && !items.length && <Box sx={{ ...noteSx, display: "flex" }}><CircularProgress size={18} /></Box>}
            {found.error && <Typography sx={{ ...noteSx, color: "error.main" }}>{found.error}</Typography>}
            {!found.loading && !found.error && !items.length && (
                <Typography sx={noteSx}>{query.trim() ? t("parts.noMatch", { query: query.trim() }) : t("parts.empty")}</Typography>
            )}
        </>
    );
}

// canSave — деталь изменена или ещё не сохранена
export default function PartMenu({ anchor, currentId, canSave, isSaving, onSelect, onSave, onEdit, onNew, onClose }) {
    const { t } = useTranslation();
    const then = (action) => (...args) => { onClose(); action(...args); };
    return (
        <Popover
            anchorEl={anchor}
            open={Boolean(anchor)}
            onClose={onClose}
            anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
            slotProps={{ paper: { sx: { width: 340, maxWidth: "calc(100vw - 32px)", maxHeight: "min(70vh, 560px)", display: "flex", flexDirection: "column" } } }}
        >
            <PartList currentId={currentId} onSelect={then(onSelect)} />
            <Divider />
            <MenuList dense sx={{ flexShrink: 0, py: 0.5 }}>
                {canSave && <Action icon={SaveIcon} disabled={isSaving} onClick={then(onSave)}>{t("common.save")}</Action>}
                <Action icon={EditIcon} onClick={then(onEdit)}>{t("part.edit")}</Action>
                <Action icon={AddIcon} onClick={then(onNew)}>{t("part.new")}</Action>
            </MenuList>
        </Popover>
    );
}
