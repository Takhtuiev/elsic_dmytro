// Редактирование профиля короба: имя, контур стенки (точки y, x), ТЭН и поверхности; сечение
// перерисовывается по мере ввода
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, IconButton, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import { NumberInput, PropertyEditTable, TABLES_GRID_SX, fieldText } from "./settingsKit";
import BoxProfileSketch from "./BoxProfileSketch";
import { BOX_GROUPS } from "./boxProfileFields";

const MAX_POINTS = 50;   // как на сервере

export default function BoxProfileEditContent({ value = {}, onChange }) {
    const { t } = useTranslation();
    const setField = useCallback((key, v) => {
        const next = { ...value };
        if (v === "") delete next[key];
        else next[key] = v;
        onChange?.(next);
    }, [value, onChange]);

    const contour = value?.wallContour || [];
    const setContour = (next) => onChange?.({ ...value, wallContour: next });
    const setPoint = (i, axis, v) => setContour(contour.map((p, k) => (k === i ? (axis === 0 ? [v, p[1]] : [p[0], v]) : p)));
    const removePoint = (i) => setContour(contour.filter((_, k) => k !== i));
    // Новая точка — продолжение последнего отрезка (или над последней точкой)
    const addPoint = () => {
        const last = contour[contour.length - 1] || [5, 0];
        const prev = contour[contour.length - 2];
        const next = prev ? [Math.max(0, 2 * last[0] - prev[0]), Math.max(0, 2 * last[1] - prev[1])] : [last[0], last[1] + 5];
        setContour([...contour, next.map((v) => (Number.isFinite(v) ? v : 0))]);
    };

    const groupRows = (g) => g.props.map((p) => ({ key: p.key, ...fieldText(t, p), unit: p.unit, step: p.step, max: p.max, value: value?.[p.key] ?? "" }));

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, width: "100%" }}>
            <TextField
                label={t("box.name")}
                value={value?.name ?? ""}
                onChange={(e) => onChange?.({ ...value, name: e.target.value })}
                size="small"
                fullWidth
                slotProps={{ htmlInput: { style: { fontWeight: 600 } } }}
            />
            <Box sx={TABLES_GRID_SX}>
                <BoxProfileSketch profile={value} numbered />
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                    {BOX_GROUPS.map((g) => (
                        <PropertyEditTable key={g.title} title={t(g.title)} rows={groupRows(g)} onChange={(key, _c, v) => setField(key, v)} />
                    ))}
                </Box>
                <Box>
                    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(4.5rem, 1fr) 5.25rem 5.25rem 2.5rem 2rem", columnGap: 0.75, rowGap: 0.4, alignItems: "center" }}>
                        <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main" }}>{t("box.contour")}</Typography>
                        <Typography sx={{ fontSize: "0.68rem", fontWeight: 600, color: "text.secondary", textAlign: "right", pr: 1 }}>y</Typography>
                        <Typography sx={{ fontSize: "0.68rem", fontWeight: 600, color: "text.secondary", textAlign: "right", pr: 1 }}>x</Typography>
                        <Box />
                        <Box />
                        <Box sx={{ gridColumn: "1 / -1", borderBottom: "1px solid", borderColor: "text.disabled", mb: 0.15 }} />
                        {contour.map((p, i) => (
                            <React.Fragment key={i}>
                                <Typography sx={{ fontSize: "0.78rem" }}>{i === 0 ? t("box.lipEnd") : i + 1}</Typography>
                                <NumberInput value={p[0]} onChange={(v) => setPoint(i, 0, v)} step={0.5} ariaLabel={t("box.pointY", { n: i + 1 })} />
                                <NumberInput value={p[1]} onChange={(v) => setPoint(i, 1, v)} step={0.5} max={i === 0 ? 0 : undefined} ariaLabel={t("box.pointX", { n: i + 1 })} />
                                <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>{t("units.mm")}</Typography>
                                <IconButton size="small" aria-label={t("box.removePoint", { n: i + 1 })} onClick={() => removePoint(i)} disabled={contour.length <= 2}>
                                    <CloseIcon fontSize="inherit" />
                                </IconButton>
                            </React.Fragment>
                        ))}
                    </Box>
                    <Button size="small" startIcon={<AddIcon fontSize="small" />} onClick={addPoint} disabled={contour.length >= MAX_POINTS} sx={{ textTransform: "none", mt: 0.5 }}>
                        {t("box.addPoint")}
                    </Button>
                    <Typography sx={{ fontSize: "0.68rem", color: "text.disabled", mt: 0.5 }}>{t("box.contourHint")}</Typography>
                </Box>
            </Box>
        </Box>
    );
}
