// Список сохранённых деталей: поиск и список слева, геометрия выбранной справа. «Open» загружает деталь в расчёт.
// Детали приходят с сервера порциями (по PAGE) с поиском по имени на сервере; «Show more» — следующая порция
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, CircularProgress, InputAdornment, TextField, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import SearchIcon from "@mui/icons-material/Search";
import { useSelector } from "react-redux";
import { selectCurrentDialog } from "../../../app/store/dialogSlice";
import { deleteCatalogItem, fetchParts, useCatalog } from "../data/catalog";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";
import { errorText } from "../../../shared/i18n/errorText";
import { formatNumber, relativeTime } from "../../../shared/i18n/format";
import PartSketch from "./PartSketch";
import ConfirmDialog from "../../../shared/ui/ConfirmDialog";

const SIDE = { left: "L", right: "R" };
const PAGE = 50;
const SEARCH_DELAY_MS = 250;   // поиск — когда пользователь перестал печатать

export default function PartsContent({ value, onChange }) {
    const { t } = useTranslation();
    const currentDialog = useSelector(selectCurrentDialog);
    const catalog = useCatalog({ autoload: false });
    const [query, setQuery] = useState("");
    // Найденные детали (по порядку сервера), есть ли ещё, загрузка, ошибка
    const [found, setFound] = useState({ parts: [], hasMore: false, loading: true, error: null });
    const requestId = useRef(0);
    // Подтверждение удаления: открыто, идёт запрос, ошибка (в окне подтверждения)
    const [deleting, setDeleting] = useState({ open: false, busy: false, error: null });

    // Порция деталей; append — добавить к уже показанным («Show more»). Ответ на устаревший запрос
    // (пользователь уже ввёл другой текст) отбрасывается
    const load = useCallback(async (q, offset, append) => {
        const id = ++requestId.current;
        setFound((prev) => ({ ...prev, loading: true, error: null }));
        try {
            const page = await fetchParts({ q, offset, limit: PAGE });
            if (id !== requestId.current) return;
            setFound((prev) => ({ parts: append ? [...prev.parts, ...page.parts] : page.parts, hasMore: page.hasMore, loading: false, error: null }));
        } catch (e) {
            if (id === requestId.current) setFound((prev) => ({ ...prev, loading: false, error: errorText(e) }));
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => load(query.trim(), 0, false), query ? SEARCH_DELAY_MS : 0);
        return () => clearTimeout(timer);
    }, [query, load]);

    // Показанные детали — актуальные из кэша (после сохранения или удаления в этой вкладке)
    const cache = useMemo(() => new Map(catalog.parts.map((p) => [p.id, p])), [catalog.parts]);
    const entries = useMemo(
        () => found.parts.filter((p) => cache.has(p.id)).map((p) => ({ key: p.id, item: cache.get(p.id) })),
        [found.parts, cache]
    );
    const selected = value?.id ? (cache.get(value.id) ?? null) : null;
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
            setDeleting({ open: true, busy: false, error: errorText(e) });
        }
    };

    const material = selected?.materialId ? catalog.materials.find((m) => m.id === selected.materialId) : null;
    const profileText = selected
        ? selected.shelves.map((s, i) => `${formatNumber(s.length)}${SIDE[s.side] ?? ""}${selected.bends[i] ? ` ∠${formatNumber(selected.bends[i].angle)}°${SIDE[selected.bends[i].direction] ?? ""}` : ""}`).join("  ")
        : "";
    const author = selected?.createdBy ? (selected.createdBy.name || t("parts.unknownAuthor")) : "—";

    return (
        <Box sx={{ display: "flex", flexDirection: "column" }}>
            <Box sx={{ p: 1.25, pb: 0 }}>
                <TextField
                    size="small"
                    fullWidth
                    placeholder={t("parts.search")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
                />
            </Box>
            <LibraryLayout
                title={t("parts.title")}
                items={entries}
                isSelected={(e) => e.item.id === selected?.id}
                onSelect={select}
                getKey={getKey}
                getLabel={(e) => e.item.name}
                getIcon={(e) => <PartSketch part={e.item} compact width={36} height={22} />}
                empty={found.loading || entries.length
                    ? t("parts.chooseInList")
                    : query.trim() ? t("parts.noMatch", { query: query.trim() }) : t("parts.empty")}
                footer={(
                    <Box sx={{ px: 0.75, pt: 1, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 0.5 }}>
                        {found.loading && <CircularProgress size={18} />}
                        {found.error && <Typography sx={{ fontSize: "0.75rem", color: "error.main" }}>{found.error}</Typography>}
                        {!found.loading && (found.hasMore || found.error) && (
                            <Button
                                size="small"
                                onClick={() => load(query.trim(), found.error ? 0 : found.parts.length, !found.error)}
                                sx={{ textTransform: "none", px: 0.5 }}
                            >
                                {found.error ? t("common.tryAgain") : t("common.showMore")}
                            </Button>
                        )}
                    </Box>
                )}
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
                                    {t("common.delete")}
                                </Button>
                            )}
                        </Box>
                        <PartSketch part={selected} />
                        <PropertyTable
                            title={t("parts.part")}
                            rows={[
                                { key: "thickness", label: t("profile.thickness"), unit: "mm", value: selected.thickness },
                                { key: "width", label: t("parts.width"), unit: "mm", value: selected.width },
                            ]}
                        />
                        <Box>
                            <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", mb: 0.25 }}>{t("profile.material")}</Typography>
                            <Typography sx={{ fontSize: "0.8rem", fontWeight: 600, overflowWrap: "anywhere" }}>
                                {material?.name ?? (selected.materialId ? t("parts.materialDeleted") : "—")}
                            </Typography>
                        </Box>
                        <Box>
                            <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", mb: 0.5 }}>{t("profile.title")}</Typography>
                            <Typography sx={{ fontFamily: "monospace", fontSize: "0.78rem", wordBreak: "break-word" }}>{profileText}</Typography>
                        </Box>
                        <Typography sx={{ fontSize: "0.7rem", color: "text.disabled" }}>
                            {t("parts.createdBy", { author, when: relativeTime(selected.updatedAt) })}{selected.canEdit ? "" : ` · ${t("part.readOnly")}`}
                        </Typography>
                    </Box>
                )}
            </LibraryLayout>
            {selected && (
                <ConfirmDialog
                    open={deleting.open}
                    title={t("parts.deleteTitle", { name: selected.name })}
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
