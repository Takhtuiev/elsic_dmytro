// Сечение профиля короба: стенка (обе половины), ТЭН-овал, ось щели и уровень концов губок.
// Координаты профиля: y — по ширине от оси щели, x — вверх в короб от концов губок (мм).
// numbered — подписать точки контура номерами (как строки таблицы)
import React, { memo } from "react";
import { useTranslation } from "react-i18next";
import { Box, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";

const PAD = 4;          // мм вокруг рисунка
const DEFAULT_SIZE = 20; // мм, если контур пустой

const isPoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

function BoxProfileSketch({ profile, numbered = false, maxHeight = 260 }) {
    const { t } = useTranslation();
    const theme = useTheme();
    const contour = (profile?.wallContour || []).filter(isPoint);
    const w = Number(profile?.heaterWidthMm), H = Math.max(Number(profile?.heaterHeightMm), w), off = Number(profile?.heaterOffsetMm);
    const hasHeater = w > 0 && H > 0 && off >= 0;
    const ys = [...contour.map((p) => p[0]), hasHeater ? w / 2 : 0, DEFAULT_SIZE / 4];
    const xs = [...contour.map((p) => p[1]), hasHeater ? off + H : 0, DEFAULT_SIZE / 4];
    const yMax = Math.max(...ys) + PAD, xMax = Math.max(...xs) + PAD, xMin = -PAD;
    const vb = `${-yMax} ${-xMax} ${2 * yMax} ${xMax - xMin}`;
    const mm = (2 * yMax) / 320;           // толщина линий ~ пикселю при ширине 320
    const path = (sign) => contour.map(([y, x], i) => `${i ? "L" : "M"}${sign * y},${-x}`).join(" ");
    const wall = theme.palette.text.secondary, hot = theme.palette.error.main, muted = theme.palette.text.disabled;
    const font = { fontSize: 11 * mm, fill: theme.palette.text.secondary, fontFamily: theme.typography.fontFamily };
    return (
        <Box component="svg" viewBox={vb} role="img" aria-label={t("box.section")}
            sx={{ width: "100%", maxHeight, display: "block", bgcolor: alpha(theme.palette.text.primary, 0.03), borderRadius: 1 }}>
            <line x1={0} y1={-xMax} x2={0} y2={-xMin} stroke={muted} strokeWidth={mm} strokeDasharray={`${3 * mm} ${2 * mm}`} />
            <line x1={-yMax} y1={0} x2={yMax} y2={0} stroke={muted} strokeWidth={mm * 0.8} strokeDasharray={`${1.5 * mm} ${1.5 * mm}`} />
            {hasHeater && <rect x={-w / 2} y={-(off + H)} width={w} height={H} rx={w / 2} fill={alpha(hot, 0.85)} />}
            {contour.length >= 2 && [1, -1].map((s) => (
                <path key={s} d={path(s)} fill="none" stroke={wall} strokeWidth={3 * mm} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {numbered && contour.map(([y, x], i) => (
                <g key={i}>
                    <circle cx={y} cy={-x} r={2.2 * mm} fill={theme.palette.primary.main} />
                    <text x={y + 3 * mm} y={-x - 2 * mm} {...font} fill={theme.palette.primary.main}>{i + 1}</text>
                </g>
            ))}
        </Box>
    );
}

export default memo(BoxProfileSketch);
