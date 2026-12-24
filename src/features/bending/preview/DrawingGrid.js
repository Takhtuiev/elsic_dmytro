// Масштабная сетка под чертежом: единица чертежа — миллиметр, поэтому шаг сетки — настоящие миллиметры.
// Начало — левый нижний угол детали. Не печатается
import React, { memo, useMemo } from "react";
import { Box } from "@mui/material";
import { NUMERIC_SX } from "../ui/uiKit";

const MIN_STEP_PX = 14;      // мелкие линии не чаще
const MAJOR_EVERY = 5;       // каждая пятая — жирнее
const MANTISSAS = [1, 2, 5, 10];

// Наименьший шаг из ряда 1-2-5 (мм), при котором линии не сливаются
function gridStep(pxPerMm) {
    const min = MIN_STEP_PX / pxPerMm;
    const power = 10 ** Math.floor(Math.log10(min));
    return power * MANTISSAS.find((m) => m * power >= min * (1 - 1e-9));
}

// Сетка для видимой части чертежа: viewBox вписан в контейнер по центру (xMidYMid meet), поля вокруг тоже видны
export function drawingGrid(svgData, containerSize) {
    if (!svgData || !(containerSize?.width > 0) || !(containerSize?.height > 0)) return null;
    const [x, y, w, h] = svgData.viewBox.split(/\s+/).map(Number);
    const pxPerMm = Math.min(containerSize.width / w, containerSize.height / h);
    if (!(pxPerMm > 0) || !Number.isFinite(pxPerMm)) return null;
    const halfW = containerSize.width / pxPerMm / 2, halfH = containerSize.height / pxPerMm / 2;
    const view = { left: x + w / 2 - halfW, right: x + w / 2 + halfW, top: y + h / 2 - halfH, bottom: y + h / 2 + halfH };
    const points = [svgData.activeData, svgData.ghostData].filter(Boolean).flatMap((l) => [...l.a, ...l.b]);
    const origin = { x: Math.min(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)) };
    const step = gridStep(pxPerMm);
    const paths = { minor: "", major: "" };
    const lines = (from, to, zero, draw) => {
        for (let i = Math.ceil((from - zero) / step); zero + i * step <= to; i++) paths[i % MAJOR_EVERY ? "minor" : "major"] += draw(zero + i * step);
    };
    lines(view.left, view.right, origin.x, (v) => `M${v} ${view.top}V${view.bottom}`);
    lines(view.top, view.bottom, origin.y, (v) => `M${view.left} ${v}H${view.right}`);
    return { ...paths, step, stepPx: step * pxPerMm };
}

export const useDrawingGrid = (svgData, containerSize) => useMemo(() => drawingGrid(svgData, containerSize), [svgData, containerSize]);

const MINOR_OPACITY = 0.035;
const MAJOR_OPACITY = 0.08;
export const DrawingGrid = memo(({ grid, color }) => grid && (
    <g className="no-print" fill="none" stroke={color} strokeWidth={1} pointerEvents="none">
        <path d={grid.minor} strokeOpacity={MINOR_OPACITY} vectorEffect="non-scaling-stroke" />
        <path d={grid.major} strokeOpacity={MAJOR_OPACITY} vectorEffect="non-scaling-stroke" />
    </g>
));
DrawingGrid.displayName = "DrawingGrid";

// Подпись в углу чертежа: шаг мелких линий
export const GridScale = memo(({ grid }) => grid && (
    <Box
        className="no-print"
        sx={{
            position: "absolute", left: 8, bottom: 6, px: 0.5, borderRadius: 0.5, display: "flex", alignItems: "center", gap: 0.75,
            ...NUMERIC_SX, fontSize: "0.75rem", lineHeight: 1.4, color: "text.secondary", bgcolor: "background.paper", pointerEvents: "none"
        }}
    >
        <Box sx={{ width: grid.stepPx, height: 5, border: "1px solid", borderTop: 0 }} />
        grid {grid.step} mm
    </Box>
));
GridScale.displayName = "GridScale";
