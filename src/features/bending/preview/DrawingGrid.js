// Масштабная сетка под чертежом: единица чертежа — миллиметр, поэтому шаг сетки — настоящие миллиметры.
// Начало — левый нижний угол детали. Размер клетки — скобкой по нижней стороне одной из клеток в свободном
// углу. Не печатается
import React, { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MONO_FONT } from "../ui/uiKit";
import { clipLength } from "./dimensionPlacement";

const MIN_STEP_PX = 14;      // мелкие линии не чаще
const MAJOR_EVERY = 5;       // каждая пятая — жирнее
const MANTISSAS = [1, 2, 5, 10];
const EDGE_PX = 8;           // подписанная клетка — не ближе к краю чертежа
const BRACKET_PX = 5;        // высота скобки
const LABEL_PX = 12;         // кегль подписи; ширина знака моноширинного шрифта — 0.6 кегля
const LABEL_GAP_PX = 6;
// Углы по порядку предпочтения: [справа, сверху]
const CORNERS = [[false, false], [true, false], [false, true], [true, true]];

// Наименьший шаг из ряда 1-2-5 (мм), при котором линии не сливаются
function gridStep(pxPerMm) {
    const min = MIN_STEP_PX / pxPerMm;
    const power = 10 ** Math.floor(Math.log10(min));
    return power * MANTISSAS.find((m) => m * power >= min * (1 - 1e-9));
}

// Всё начерченное отрезками: контуры, выносные и размерные линии, тексты размеров (их средняя линия)
function drawingSegments(layers) {
    const chain = (points) => points.slice(1).map((p, i) => [points[i], p]);
    const textLine = ({ x, y, angle, text, fontSize }) => {
        const half = (text.length * fontSize * 0.6) / 2, turn = (angle * Math.PI) / 180;
        const dx = Math.cos(turn) * half, dy = Math.sin(turn) * half;
        return [{ x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }];
    };
    return layers.flatMap((l) => [
        ...chain(l.a), ...chain(l.b),
        ...(l.dims || []).flatMap((d) => d.lines),
        ...[...(l.labels || []), ...(l.angles || [])].map(textLine)
    ]);
}

// Скобка с подписью — у того угла, где меньше всего линий чертежа под ними
function cellLabel({ view, origin, step, pxPerMm, layers }, t) {
    const px = (v) => v / pxPerMm;
    const text = t("view.grid", { step });
    const textWidth = px(text.length * LABEL_PX * 0.6);
    const segments = drawingSegments(layers);
    const candidates = CORNERS.map(([right, top]) => {
        // крайняя целая клетка: левая и нижняя стороны
        const x = right
            ? origin.x + (Math.floor((view.right - px(EDGE_PX) - origin.x) / step) - 1) * step
            : origin.x + Math.ceil((view.left + px(EDGE_PX) - origin.x) / step) * step;
        const y = top
            ? origin.y + (Math.ceil((view.top + px(EDGE_PX) - origin.y) / step) + 1) * step
            : origin.y + Math.floor((view.bottom - px(EDGE_PX) - origin.y) / step) * step;
        const width = step + px(LABEL_GAP_PX) + textWidth;
        const center = { x: right ? x + step - width / 2 : x + width / 2, y: y - px(BRACKET_PX) / 2 };
        const covered = segments.reduce((sum, [p, q]) => (
            sum + clipLength(p.x - center.x, p.y - center.y, q.x - center.x, q.y - center.y, width / 2, px(LABEL_PX) / 2)
        ), 0);
        return {
            text, covered,
            bracket: `M${x} ${y - px(BRACKET_PX)}V${y}H${x + step}V${y - px(BRACKET_PX)}`,
            textX: right ? x - px(LABEL_GAP_PX) : x + step + px(LABEL_GAP_PX),
            textY: center.y,
            anchor: right ? "end" : "start",
            fontSize: px(LABEL_PX)
        };
    });
    return candidates.reduce((best, c) => (c.covered < best.covered ? c : best));
}

// Сетка для видимой части чертежа: viewBox вписан в контейнер по центру (xMidYMid meet), поля вокруг тоже видны
export function drawingGrid(svgData, containerSize, t) {
    if (!svgData || !(containerSize?.width > 0) || !(containerSize?.height > 0)) return null;
    const [x, y, w, h] = svgData.viewBox.split(/\s+/).map(Number);
    const pxPerMm = Math.min(containerSize.width / w, containerSize.height / h);
    if (!(pxPerMm > 0) || !Number.isFinite(pxPerMm)) return null;
    const halfW = containerSize.width / pxPerMm / 2, halfH = containerSize.height / pxPerMm / 2;
    const view = { left: x + w / 2 - halfW, right: x + w / 2 + halfW, top: y + h / 2 - halfH, bottom: y + h / 2 + halfH };
    const layers = [svgData.activeData, svgData.ghostData, svgData.blueData].filter(Boolean);
    const points = [svgData.activeData, svgData.ghostData].filter(Boolean).flatMap((l) => [...l.a, ...l.b]);
    const origin = { x: Math.min(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)) };
    const step = gridStep(pxPerMm);
    const paths = { minor: "", major: "" };
    const lines = (from, to, zero, draw) => {
        for (let i = Math.ceil((from - zero) / step); zero + i * step <= to; i++) paths[i % MAJOR_EVERY ? "minor" : "major"] += draw(zero + i * step);
    };
    lines(view.left, view.right, origin.x, (v) => `M${v} ${view.top}V${view.bottom}`);
    lines(view.top, view.bottom, origin.y, (v) => `M${view.left} ${v}H${view.right}`);
    return { ...paths, label: cellLabel({ view, origin, step, pxPerMm, layers }, t) };
}

export const useDrawingGrid = (svgData, containerSize) => {
    const { t } = useTranslation();
    return useMemo(() => drawingGrid(svgData, containerSize, t), [svgData, containerSize, t]);
};

const MINOR_OPACITY = 0.035;
const MAJOR_OPACITY = 0.08;
// haloColor — фон: подпись читается поверх линий сетки
export const DrawingGrid = memo(({ grid, color, labelColor, haloColor }) => grid && (
    <g className="no-print" pointerEvents="none">
        <g fill="none" stroke={color} strokeWidth={1}>
            <path d={grid.minor} strokeOpacity={MINOR_OPACITY} vectorEffect="non-scaling-stroke" />
            <path d={grid.major} strokeOpacity={MAJOR_OPACITY} vectorEffect="non-scaling-stroke" />
        </g>
        <path d={grid.label.bracket} fill="none" stroke={labelColor} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <text
            x={grid.label.textX} y={grid.label.textY} textAnchor={grid.label.anchor} dominantBaseline="central"
            fontSize={grid.label.fontSize} fontFamily={MONO_FONT} fill={labelColor}
            stroke={haloColor} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke" vectorEffect="non-scaling-stroke"
        >
            {grid.label.text}
        </text>
    </g>
));
DrawingGrid.displayName = "DrawingGrid";
