import React, { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Paper, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
    decimalsForStep,
    decimateColumns,
    formatNumber,
    isMonotoneX,
    makeScale,
    niceStep,
    monotonePath,
    niceTicks,
    polylinePath,
    resolveDomain,
    sampleMonotone,
    splitSegments,
    valueAtX
} from "./chartMath";
import { placeAxisMarks, placeLabels } from "./labelPlacement";
import { unitText } from "../i18n/format";
import {
    LEGEND_ROW_HEIGHT,
    MARKER_MIN_RADIUS,
    PLOT_BOTTOM,
    PLOT_TOP,
    PLOT_TOP_WITH_HEADER,
    TICK_FONT,
    VALUE_FONT
} from "./chartLayout";

// Подписи линий с одинаковым текстом почти в одном месте (две линии на «5 мм») — одна, самая важная
const dedupeAxisMarks = (marks) => {
    const kept = [];
    for (const m of [...marks].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))) {
        if (!kept.some((k) => k.text === m.text && Math.abs(k.pos - m.pos) < Math.max(k.size, m.size))) kept.push(m);
    }
    return kept;
};

// ============================================================================
// Оформление
// ============================================================================
const FONT_FAMILY = '"Roboto Mono","SF Mono",Consolas,"Liberation Mono",monospace';
const CHAR_WIDTH = 0.6;              // ширина символа моноширинного шрифта, доля от кегля
const PX_PER_Y_TICK = 26;            // желаемое расстояние между делениями по вертикали
const PX_PER_X_TICK = 72;            // ...и по горизонтали
const AXIS_LABEL_GAP = 12;           // минимальный зазор между подписями на оси
const RANGE_OPACITY = 0.07;
const EDGE_MARK_PRIORITY = Infinity;  // подписи краёв оси X главнее любых отметок
const TOP_HEADROOM_STEPS = 0.5;     // запас над максимумом данных, доля шага сетки
const SMOOTH_MAX_POINTS_PER_PX = 1 / 3;  // сглаживать, если точек не больше 1 на 3 px
const DOTS_MAX_POINTS_PER_PX = 1 / 3;    // точки узлов рисовать, если не гуще 1 на 3 px (точка ~2 px — ещё раздельны)
const DOT_OPACITY = 0.8;                 // непрозрачность точек узлов (и их серединки)
const DOT_INNER_FRACTION = 0.45;          // белая серединка точки узла (светлая тема), доля диаметра
const DECIMATE_POINTS_PER_PX = 1.5;      // прореживать, если гуще 1,5 точки на px

const textWidth = (text, fontSize) => String(text).length * fontSize * CHAR_WIDTH;
// Единица после числа — всегда слитно («180°», «12mm», «111.6s»)
const unitSuffix = (unit) => unitText(unit) || "";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// Значение предела: как у делений, а если оно не «круглое» — на один знак точнее
function formatExact(value, baseDecimals, step) {
    const close = Math.abs(Number(value.toFixed(baseDecimals)) - value) <= Math.max(step * 0.005, Math.abs(value) * 1e-9);
    return formatNumber(value, close ? baseDecimals : baseDecimals + 1);
}

// Легенда: пункты слева направо, не влезающие — в следующую строку. Первая строка короче на место
// переключателя вида (reserve). Пункт { line: true } — образец линии, иначе — квадрат заливки
const LEGEND_X = 6;
const LEGEND_BOX = 9;
const LEGEND_LINE = 14;
const LEGEND_GAP = 10;
const legendMark = (it) => (it.line ? LEGEND_LINE : LEGEND_BOX);
function layoutLegend(items, width, reserve) {
    const placed = [];
    let x = LEGEND_X;
    let row = 0;
    for (const it of items) {
        const w = legendMark(it) + 3 + textWidth(it.label, TICK_FONT);
        const xMax = width - 4 - (row === 0 ? reserve : 0);
        if (x + w > xMax && (x > LEGEND_X || row === 0)) {
            row++;
            x = LEGEND_X;
        }
        placed.push({ ...it, x, row });
        x += w + LEGEND_GAP;
    }
    return { items: placed, rows: placed.length ? row + 1 : 0 };
}

// Предпочтительная сторона подписи: с выпуклой стороны кривой (у максимума — сверху,
// у минимума — снизу), у концов — от кривой наружу и чуть вверх
function preferredSide(x, y, [prev, next], kind, xs, ys) {
    const A = prev ? [xs(prev[0]), ys(prev[1])] : null;
    const B = next ? [xs(next[0]), ys(next[1])] : null;
    const norm = (vx, vy) => {
        const len = Math.hypot(vx, vy);
        return len > 1e-9 ? { vx: vx / len, vy: vy / len } : null;
    };
    const wantDown = kind === "min";
    const side = (tx, ty) => {
        // Нормаль к касательной, смотрящая вверх (или вниз для минимума)
        let n = norm(-ty, tx) || { vx: 0, vy: -1 };
        if ((n.vy > 0) !== wantDown) n = { vx: -n.vx, vy: -n.vy };
        return n;
    };
    if (A && B) {
        const convex = norm(x - (A[0] + B[0]) / 2, y - (A[1] + B[1]) / 2);
        const t = norm(B[0] - A[0], B[1] - A[1]) || { vx: 1, vy: 0 };
        const n = side(t.vx, t.vy);
        if (kind === "max" || kind === "min" || !convex) return n;
        return convex.vx * n.vx + convex.vy * n.vy > 0 ? convex : n;
    }
    const other = A || B;
    if (!other) return wantDown ? { vx: 0, vy: 1 } : { vx: 0, vy: -1 };
    const away = norm(x - other[0], y - other[1]) || { vx: 0, vy: -1 };
    const n = side(away.vx, away.vy);
    return norm(away.vx * 0.5 + n.vx, away.vy * 0.5 + n.vy) || n;
}

function minorStepFor(step) {
    const mantissa = Math.round(step / 10 ** Math.floor(Math.log10(step)));
    return step / (mantissa === 2 ? 4 : 5);
}

// ============================================================================
// Подготовка всей геометрии графика (чистая функция: chart + размеры + тема)
// ============================================================================
export function buildChartModel(chart, width, height, palette, { headerReserve = 0 } = {}) {
    const xAxis = chart.axes?.x || {};
    const yAxis = chart.axes?.y || {};
    const units = { x: xAxis.unit ?? "mm", y: yAxis.unit ?? "°" };
    const showPoints = chart.showPoints !== false;
    const showLabels = chart.showLabels !== false;

    // --- Ряды ---
    const graphs = (chart.graphs || [])
        .filter(g => g && Array.isArray(g.points) && g.points.length >= 2)
        .map((g, index) => {
            const segments = splitSegments(g.points);
            return {
                index,
                name: g.name || `#${index + 1}`,
                segments,
                monotone: isMonotoneX(segments),
                color: g.color || palette.text.primary,
                opacity: isNum(g.opacity) ? Math.max(0, Math.min(1, g.opacity)) : 1,
                lineWidth: isNum(g.lineWidth) && g.lineWidth > 0 ? g.lineWidth : 1.5,
                showMarker: g.showMarker !== false,
                // узлы расчёта, когда линия — частая выборка гладкой кривой между ними: точки рисуются по ним
                nodePoints: Array.isArray(g.nodePoints) ? g.nodePoints.filter(p => Array.isArray(p) && isNum(p[0]) && isNum(p[1])) : null,
                dashArray: g.dashArray || null,
                // dots: false — точки узлов не рисовать (кривая построена не по узлам расчёта)
                noDots: g.dots === false,
                // цвет вдоль оси X: [[x, цвет], …] по возрастанию x (например, по толщине: верх → середина → низ)
                strokeGradient: Array.isArray(g.strokeGradient) && g.strokeGradient.length >= 2 ? g.strokeGradient : null
            };
        })
        .filter(g => g.segments.length > 0);

    // --- Границы данных ---
    let xLo = Infinity, xHi = -Infinity, yLo = Infinity, yHi = -Infinity;
    for (const g of graphs) {
        for (const seg of g.segments) {
            for (const [x, y] of seg) {
                if (x < xLo) xLo = x;
                if (x > xHi) xHi = x;
                if (y < yLo) yLo = y;
                if (y > yHi) yHi = y;
            }
        }
    }
    for (const r of yAxis.ranges || []) {
        // Зоны с extendDomain: false заливают только видимую часть и шкалу не растягивают
        if (isNum(r?.from) && isNum(r?.to) && r.extendDomain !== false) {
            yLo = Math.min(yLo, r.from, r.to);
            yHi = Math.max(yHi, r.from, r.to);
        }
    }

    // --- Поля и масштабы (поле слева зависит от ширины подписей делений) ---
    // Легенда (chart.legend: [{ label, color, opacity }]) — строка над областью графика
    const legendItems = (chart.legend || []).filter(it => it && it.label);
    const legend = layoutLegend(legendItems, width, headerReserve);
    const top = legendItems.length || headerReserve > 0
        ? PLOT_TOP_WITH_HEADER + Math.max(0, legend.rows - 1) * LEGEND_ROW_HEIGHT
        : PLOT_TOP;
    const bottom = PLOT_BOTTOM;
    const roughH = Math.max(20, height - top - bottom);
    // Над максимумом — не меньше половины шага сетки (если верх шкалы не задан явно)
    if (!isNum(yAxis.max) && yHi > yLo) {
        const lo = isNum(yAxis.min) ? yAxis.min : yLo;
        yHi += niceStep(yHi - lo, roughH / PX_PER_Y_TICK) * TOP_HEADROOM_STEPS;
    }
    const [yd0, yd1] = resolveDomain(yAxis, yLo, yHi, { nice: true, targetTicks: roughH / PX_PER_Y_TICK });
    const yMinV = Math.min(yd0, yd1), yMaxV = Math.max(yd0, yd1);
    const yTickInfo = niceTicks(yMinV, yMaxV, roughH / PX_PER_Y_TICK);
    const yDecimals = decimalsForStep(yTickInfo.step);
    const fmtY = (v) => formatNumber(v, yDecimals);

    const yLimitItems = [];
    for (const line of yAxis.lines || []) {
        if (isNum(line?.value)) yLimitItems.push({ value: line.value, color: line.color, label: line.label });
    }
    for (const r of yAxis.ranges || []) {
        if (isNum(r?.from) && isNum(r?.to) && r.from !== r.to && r.marks !== false) {
            yLimitItems.push({ value: r.from, color: r.color }, { value: r.to, color: r.color });
        }
    }
    const yLimits = yLimitItems.filter((it, i, a) =>
        it.value >= yMinV - 1e-9 && it.value <= yMaxV + 1e-9 && a.findIndex(o => Math.abs(o.value - it.value) < 1e-9) === i
    );

    const fmtYExact = (v) => formatExact(v, yDecimals, yTickInfo.step);
    const yTickValues = [...yTickInfo.ticks];
    for (const edge of [yMinV, yMaxV]) {
        if (Number.isFinite(edge) && !yTickValues.some(v => Math.abs(v - edge) < 1e-9)) {
            yTickValues.push(edge);
        }
    }
    yTickValues.sort((a, b) => a - b);

    // Правило единиц: единица оси пишется один раз — у самой верхней подписи оси Y
    // и у подписи правого края оси X. Поле слева — с запасом под неё у любой подписи.
    const yUnitText = unitSuffix(units.y);
    const xUnitText = unitSuffix(units.x);
    const leftLabelChars = Math.max(
        1,
        ...yTickValues.map(t => fmtYExact(t).length + yUnitText.length),
        ...yLimits.map(l => fmtYExact(l.value).length + yUnitText.length)
    );
    const left = Math.round(Math.max(24, textWidth("0".repeat(leftLabelChars), TICK_FONT) + 9));

    // Подписи концов кривых справа (последняя точка у правого края)
    const [xd0, xd1] = resolveDomain(xAxis, xLo, xHi, { nice: false, targetTicks: 5 });
    const xMinV = Math.min(xd0, xd1), xMaxV = Math.max(xd0, xd1);
    const endCandidates = [];
    if (showLabels) {
        for (const g of graphs) {
            if (!g.showMarker) continue;
            const lastSeg = g.segments[g.segments.length - 1];
            const last = lastSeg[lastSeg.length - 1];
            if (Math.abs(last[0] - (xd1 >= xd0 ? xMaxV : xMinV)) <= (xMaxV - xMinV) * 1e-6 && last[1] >= yMinV && last[1] <= yMaxV) {
                endCandidates.push({ graph: g, point: last });
            }
        }
    }
    const fmtValue = (v) => (units.y === "°" ? String(Math.round(v)) : fmtY(v)) + yUnitText;
    const rightChars = endCandidates.reduce((m, c) => Math.max(m, fmtValue(c.point[1]).length), 0);
    // Подпись правого края шкалы X центрирована на рамке — поле справа не меньше её половины
    const xEdgeTicks = niceTicks(xMinV, xMaxV, Math.max(2, (width - left - 10) / PX_PER_X_TICK));
    const xEdgeHalf = textWidth(formatExact(xd1, decimalsForStep(xEdgeTicks.step), xEdgeTicks.step) + xUnitText, TICK_FONT) / 2;
    const right = Math.round(Math.max(rightChars ? textWidth("0".repeat(rightChars), VALUE_FONT) + 10 : 10, xEdgeHalf + 3));

    const plot = { l: left, r: Math.max(left + 10, width - right), t: top, b: Math.max(top + 10, height - bottom) };
    const wPlot = plot.r - plot.l;
    const hPlot = plot.b - plot.t;

    const xs = makeScale(xd0, xd1, plot.l, plot.r);
    const ys = makeScale(yd0, yd1, plot.b, plot.t);

    // --- Деления ---
    const xTickInfo = niceTicks(xMinV, xMaxV, Math.max(2, wPlot / PX_PER_X_TICK));
    const xDecimals = decimalsForStep(xTickInfo.step);
    const fmtX = (v) => formatNumber(v, xDecimals);
    const minorX = [];
    const minorY = [];
    {
        const sx = minorStepFor(xTickInfo.step);
        if (wPlot / ((xMaxV - xMinV) / sx) >= 6) {
            for (let v = Math.ceil(xMinV / sx) * sx; v <= xMaxV + 1e-9; v += sx) minorX.push(xs(v));
        }
        const sy = minorStepFor(yTickInfo.step);
        if (hPlot / ((yMaxV - yMinV) / sy) >= 5) {
            for (let v = Math.ceil(yMinV / sy) * sy; v <= yMaxV + 1e-9; v += sy) minorY.push(ys(v));
        }
    }

    // --- Кривые в пикселях ---
    const curvesForLabels = [];
    const series = graphs.map(g => {
        const pixelSegments = [];
        // Точки, где кривую обрезает граница вида: это не концы и не экстремумы данных
        const cutPoints = new Set();
        let visibleCount = 0;
        let minP = null, maxP = null, firstP = null, lastP = null;
        for (const seg of g.segments) {
            // Видимая часть по x (с соседними точками для непрерывности линии у края)
            let a = 0, b = seg.length - 1;
            while (a < seg.length && (seg[a][0] < xMinV || seg[a][0] > xMaxV)) a++;
            while (b >= 0 && (seg[b][0] < xMinV || seg[b][0] > xMaxV)) b--;
            if (a > b) continue;
            if (a > 0) cutPoints.add(seg[a]);
            if (b < seg.length - 1) cutPoints.add(seg[b]);
            for (let i = a; i <= b; i++) {
                const p = seg[i];
                if (p[0] < xMinV || p[0] > xMaxV) continue;
                visibleCount++;
                if (!firstP) firstP = p;
                lastP = p;
                if (!minP || p[1] < minP[1]) minP = p;
                if (!maxP || p[1] > maxP[1]) maxP = p;
            }
            const from = Math.max(0, a - 1), to = Math.min(seg.length - 1, b + 1);
            let px = [], py = [];
            for (let i = from; i <= to; i++) {
                px.push(xs(seg[i][0]));
                py.push(ys(seg[i][1]));
            }
            if (g.monotone && px.length > wPlot * DECIMATE_POINTS_PER_PX) ({ px, py } = decimateColumns(px, py));
            pixelSegments.push({ px, py, rawCount: to - from + 1 });
        }
        const sparse = visibleCount <= wPlot * SMOOTH_MAX_POINTS_PER_PX;
        // Для подписей — ровно то, что нарисовано: у сглаженных кривых частая выборка сплайна
        for (const seg of pixelSegments) {
            const shape = g.monotone && sparse ? sampleMonotone(seg.px, seg.py) : seg;
            curvesForLabels.push({ xs: shape.px, ys: shape.py, graphIndex: g.index });
        }
        const path = pixelSegments
            .map(s => (g.monotone && sparse ? monotonePath(s.px, s.py) : polylinePath(s.px, s.py)))
            .filter(Boolean)
            .join(" ");
        let dots = "";
        // dots: false — кривая не из узлов расчёта (например, построена по формуле), точки не нужны
        if (!showPoints || g.noDots) {
            // без точек
        } else if (g.nodePoints) {
            const vis = g.nodePoints.filter(p => p[0] >= xMinV && p[0] <= xMaxV);
            if (vis.length <= wPlot * DOTS_MAX_POINTS_PER_PX) for (const p of vis) dots += `M${xs(p[0]).toFixed(1)} ${ys(p[1]).toFixed(1)}h0`;
        } else if (visibleCount <= wPlot * DOTS_MAX_POINTS_PER_PX) {
            for (const s of pixelSegments) {
                for (let i = 0; i < s.px.length; i++) {
                    if (s.px[i] >= plot.l - 0.5 && s.px[i] <= plot.r + 0.5) dots += `M${s.px[i].toFixed(1)} ${s.py[i].toFixed(1)}h0`;
                }
            }
        }
        return { ...g, path, dots, minP, maxP, firstP, lastP, cutPoints };
    });

    // --- Маркеры и подписи значений ---
    const markers = [];
    const valueLabels = [];
    const endKeys = new Set(endCandidates.map(c => c.graph.index));
    for (const s of series) {
        if (!s.showMarker || !showPoints || !s.firstP) continue;
        const pts = [];
        const add = (p, kind) => {
            if (!p || p[1] < yMinV || p[1] > yMaxV || s.cutPoints.has(p)) return;
            if (pts.some(q => q.p === p)) return;
            pts.push({ p, kind });
        };
        add(s.maxP, "max");
        add(s.minP, "min");
        add(s.firstP, "first");
        add(s.lastP, "last");
        // Соседи точки на кривой — чтобы класть подпись с выпуклой стороны, а не на линию
        const neighbors = (p) => {
            for (const seg of s.segments) {
                const i = seg.indexOf(p);
                if (i >= 0) return [seg[i - 1] || null, seg[i + 1] || null];
            }
            return [null, null];
        };
        for (const { p, kind } of pts) {
            const x = xs(p[0]), y = ys(p[1]);
            const fill = kind === "min" ? palette.info.main : kind === "max" ? palette.error.main : s.color;
            const r = Math.max(MARKER_MIN_RADIUS, s.lineWidth * 1.2);
            markers.push({ key: `${s.index}-${kind}`, x, y, r, fill, opacity: s.opacity });
            if (!showLabels) continue;
            if (endKeys.has(s.index) && p === s.lastP) continue;
            const text = fmtValue(p[1]);
            valueLabels.push({
                key: `${s.index}-${kind}`,
                graphIndex: s.index,
                x, y, r,
                text,
                color: s.color,
                opacity: s.opacity,
                w: textWidth(text, VALUE_FONT) + 2,
                h: VALUE_FONT + 1,
                priority: kind === "max" || kind === "min" ? 3 : 2,
                prefer: preferredSide(x, y, neighbors(p), kind, xs, ys)
            });
        }
    }

    // Подписи концов кривых справа, разведённые по вертикали с лимитом сдвига
    for (let i = endCandidates.length - 1; i >= 0; i--) {
        const a = endCandidates[i];
        if (endCandidates.some((b, j) => j < i && fmtValue(b.point[1]) === fmtValue(a.point[1]) && Math.abs(ys(b.point[1]) - ys(a.point[1])) < 6)) endCandidates.splice(i, 1);
    }
    const endLabels = placeAxisMarks(
        endCandidates.map((c, i) => ({
            key: `end-${c.graph.index}`,
            pos: ys(c.point[1]),
            size: VALUE_FONT + 2,
            priority: endCandidates.length - i,
            anchorY: ys(c.point[1]),
            text: fmtValue(c.point[1]),
            color: c.graph.color,
            opacity: c.graph.opacity
        })),
        { lo: plot.t + 4, hi: plot.b - 2, gap: 2, maxShift: 36 }
    ).map((m) => ({ ...m, x: plot.r + 5, y: m.labelPos }));

    // --- Пределы и подписи осей ---
    const yLimitMarks = placeAxisMarks(
        dedupeAxisMarks(yLimits.map((l, i) => ({
            value: l.value,
            y: ys(l.value),
            pos: ys(l.value),
            size: TICK_FONT + 2,
            priority: l.priority ?? (yLimits.length - i),
            color: l.color || palette.text.secondary,
            text: fmtYExact(l.value)
        }))),
        // как и подписи делений, подпись предела на краю центрируется по рамке, а не вдавливается внутрь
        { lo: plot.t - (TICK_FONT + 2) / 2, hi: plot.b + (TICK_FONT + 2) / 2, gap: 2, maxShift: 16 }
    ).map((m) => ({ ...m, labelY: m.labelPos }));

    const yTicks = yTickValues.map(v => {
        const y = ys(v);
        const isEdge = Math.abs(v - yMinV) < 1e-9 || Math.abs(v - yMaxV) < 1e-9;
        const overlapsLimit = yLimitMarks.some(m => Math.abs(m.labelY - y) < AXIS_LABEL_GAP);
        const overlapsEdge = !isEdge && (
            Math.abs(y - plot.t) < AXIS_LABEL_GAP ||
            Math.abs(y - plot.b) < AXIS_LABEL_GAP
        );
        return {
            value: v,
            y,
            text: isEdge ? fmtYExact(v) : fmtY(v),
            hidden: overlapsLimit || overlapsEdge,
            isLimit: isEdge || yLimits.some(l => Math.abs(l.value - v) < 1e-9)
        };
    });

    // Единица оси Y — у самой верхней видимой подписи (деление или предел)
    {
        const topLabel = [
            ...yTicks.filter(t => !t.hidden).map(t => ({ item: t, y: t.y })),
            ...yLimitMarks.map(m => ({ item: m, y: m.labelY }))
        ].sort((a, b) => a.y - b.y)[0];
        if (topLabel) topLabel.item.text += yUnitText;
    }

    // Правило то же, что для оси Y: из линий с одинаковым значением показывается первая
    // (и сама линия, и её подпись на оси) — важная линия ставится в списке раньше.
    const xLines = (xAxis.lines || [])
        .filter((l, i, a) => isNum(l?.value) && l.value >= xMinV - 1e-9 && l.value <= xMaxV + 1e-9
            && a.findIndex(o => isNum(o?.value) && Math.abs(o.value - l.value) < 1e-9) === i)
        .map(l => ({ ...l, x: xs(l.value) }));

    const xTickValues = [...xTickInfo.ticks];
    for (const edge of [xMinV, xMaxV]) {
        if (Number.isFinite(edge) && !xTickValues.some(v => Math.abs(v - edge) < 1e-9)) {
            xTickValues.push(edge);
        }
    }
    xTickValues.sort((a, b) => a - b);
    const xTickXs = xTickValues.map(v => xs(v));

    const leftEdgeText = formatExact(xd0, xDecimals, xTickInfo.step);
    // Единица оси X — у подписи правого края (она есть всегда)
    const rightEdgeText = formatExact(xd1, xDecimals, xTickInfo.step) + xUnitText;
    const leftEdgeHalfW = textWidth(leftEdgeText, TICK_FONT) / 2;
    const rightEdgeHalfW = textWidth(rightEdgeText, TICK_FONT) / 2;

    // Подписи всех значимых линий имеют приоритет над делениями шкалы
    const rawXLimits = dedupeAxisMarks(xLines
        .filter(l => l.axisMark !== false)
        .map((l, i) => {
            const text = formatExact(l.value, xDecimals, xTickInfo.step) + (Math.abs(l.value - xd1) < 1e-9 ? xUnitText : "");
            return {
                value: l.value,
                x: l.x,
                pos: l.x,
                size: textWidth(text, TICK_FONT),
                priority: l.priority ?? (100 - i),
                color: l.color || palette.text.secondary,
                bold: true,
                text
            };
        }));
    // Края шкалы показываются всегда и не сдвигаются: подписи линий рядом с ними отодвигаются сами.
    // Если на краю стоит линия, её подпись и есть подпись края.
    for (const [value, text] of [[xd0, leftEdgeText], [xd1, rightEdgeText]]) {
        if (rawXLimits.some(m => Math.abs(m.value - value) < 1e-9)) continue;
        const x = xs(value);
        rawXLimits.push({ value, x, pos: x, size: textWidth(text, TICK_FONT), priority: EDGE_MARK_PRIORITY, fixed: true, color: palette.text.secondary, bold: false, text });
    }

    const xLimitMarks = placeAxisMarks(rawXLimits, {
        // подписи краёв центрированы на рамке и выходят за неё на полширины
        lo: plot.l - leftEdgeHalfW,
        hi: plot.r + rightEdgeHalfW,
        gap: 6,
        maxShift: 22,
        // симметричная раскладка от нуля — только если ноль внутри шкалы, а не на краю
        centerPos: xMinV < 0 && xMaxV > 0 ? xs(0) : null
    }).map((m) => ({ ...m, labelX: m.labelPos }));

    const xTicks = xTickValues.map((v, i) => {
        const x = xTickXs[i];
        const isEdge = Math.abs(v - xMinV) < 1e-9 || Math.abs(v - xMaxV) < 1e-9;
        const text = isEdge ? formatExact(v, xDecimals, xTickInfo.step) : fmtX(v);
        const halfW = textWidth(text, TICK_FONT) / 2;
        const overlapsLimit = xLimitMarks.some(m => Math.abs(m.labelX - x) < m.size / 2 + halfW + 4);
        const overlapsEdge = !isEdge && (
            Math.abs(x - plot.l) < leftEdgeHalfW + halfW + 4 ||
            Math.abs(x - plot.r) < rightEdgeHalfW + halfW + 4
        );
        // края подписаны отметками (xLimitMarks)
        return { value: v, x, text, hidden: isEdge || overlapsLimit || overlapsEdge };
    });

    // Текстовые пометки на вертикальных линиях («Центр», «Гибочная зона…»)
    const xLineNotes = xLines.filter(l => l.label).map((l, i) => ({
        key: `xnote-${i}`,
        x: l.x,
        text: l.label,
        color: l.color || palette.text.secondary,
        anchor: l.x > plot.r - textWidth(l.label, TICK_FONT) - 6 ? "end" : "start"
    }));
    const yLineNotes = (yAxis.lines || []).filter(l => l?.label && isNum(l.value) && l.value >= yMinV && l.value <= yMaxV)
        .map((l, i) => ({ key: `ynote-${i}`, y: ys(l.value), text: l.label, color: l.color || palette.text.secondary }));

    // Диапазоны по X (зоны): заливка + подпись по центру сверху
    const xRanges = (xAxis.ranges || [])
        .filter(r => isNum(r?.from) && isNum(r?.to) && r.from !== r.to)
        .map((r, i) => {
            const a = xs(Math.max(Math.min(r.from, r.to), xMinV));
            const b = xs(Math.min(Math.max(r.from, r.to), xMaxV));
            return { key: `xr-${i}`, x: Math.min(a, b), w: Math.abs(a - b), color: r.color, opacity: isNum(r.opacity) ? r.opacity : RANGE_OPACITY, label: r.label, labelColor: r.labelColor || r.color };
        })
        .filter(r => r.w > 0);
    const xRangeNotes = xRanges.filter(r => r.label).map(r => {
        const w = textWidth(r.label, TICK_FONT);
        const cx = Math.min(Math.max(r.x + r.w / 2, plot.l + w / 2 + 3), plot.r - w / 2 - 3);
        return { key: `${r.key}-note`, x: cx, text: r.label, color: r.labelColor || palette.text.secondary, w };
    });

    // Пометки линий — препятствия для подписей значений
    const noteRects = [
        ...xRangeNotes.map(n => ({ l: n.x - n.w / 2 - 2, r: n.x + n.w / 2 + 2, t: plot.t + 1, b: plot.t + 3 + TICK_FONT + 2 })),
        ...xLineNotes.map(n => {
            const w = textWidth(n.text, TICK_FONT) + 4;
            const x0 = n.anchor === "end" ? n.x - 3 - w : n.x + 1;
            return { l: x0, r: x0 + w, t: plot.t + 1, b: plot.t + 3 + TICK_FONT + 2 };
        }),
        ...yLineNotes.map(n => {
            const w = textWidth(n.text, TICK_FONT) + 4;
            return { l: plot.r - 3 - w, r: plot.r - 1, t: n.y - 2 - TICK_FONT - 1, b: n.y };
        })
    ];
    // Одинаковые значения в одной точке (несколько кривых сходятся) — одна подпись
    for (let i = valueLabels.length - 1; i >= 0; i--) {
        const a = valueLabels[i];
        if (valueLabels.some((b, j) => j < i && b.text === a.text && Math.hypot(b.x - a.x, b.y - a.y) < 6)) valueLabels.splice(i, 1);
    }
    // Все подписи расставляются совместно (кандидаты + отжиг) — и одиночные, и скопления
    const placement = placeLabels({ labels: valueLabels, curves: curvesForLabels, markers, plot, obstacles: noteRects });

    // Полосы по Y; границы могут быть ±Infinity (крайние температурные зоны)
    const isBound = (v) => typeof v === "number" && !Number.isNaN(v);
    const yRanges = (yAxis.ranges || [])
        .filter(r => isBound(r?.from) && isBound(r?.to) && r.from !== r.to)
        .map((r, i) => {
            const lo = Math.max(Math.min(r.from, r.to), yMinV);
            const hi = Math.min(Math.max(r.from, r.to), yMaxV);
            if (!(hi > lo)) return null;
            const a = ys(lo);
            const b = ys(hi);
            return { key: `yr-${i}`, y: Math.min(a, b), h: Math.abs(a - b), color: r.color, opacity: isNum(r.opacity) ? r.opacity : RANGE_OPACITY };
        })
        .filter(r => r && r.h > 0);
    // Заливки: points — одно или несколько колец, разделённых null; одна заливка = один path
    const fillPolygons = (chart.fillPolygons || [])
        .map((polygon, i) => {
            let d = "";
            let ring = "";
            let ringLen = 0;
            const closeRing = () => {
                if (ringLen >= 3) d += ring + "Z";
                ring = "";
                ringLen = 0;
            };
            for (const p of polygon.points || []) {
                if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) {
                    closeRing();
                    continue;
                }
                ring += `${ringLen ? "L" : "M"}${xs(p[0]).toFixed(1)} ${ys(p[1]).toFixed(1)}`;
                ringLen++;
            }
            closeRing();
            if (!d) return null;
            return {
                key: polygon.key ?? `poly-${i}`,
                d,
                color: polygon.color || palette.success.main,
                opacity: isNum(polygon.opacity) ? polygon.opacity : 0.15
            };
        })
        .filter(Boolean);

    // Сетка и рамка не рисуются там, где проходит линия предела: пунктир не должен лежать
    // поверх другой линии. Сторона рамки, совпадающая с пределом, заменяется самим пределом.
    const gridLayout = () => {
        const near = (a, b) => Math.abs(a - b) < 0.5;
        const yBusy = [plot.t, plot.b, ...yLimitMarks.map(m => m.y)];
        const xBusy = [plot.l, plot.r, ...xLines.map(l => l.x)];
        const freeY = (y) => !yBusy.some(b => near(b, y));
        const freeX = (x) => !xBusy.some(b => near(b, x));
        return {
            minorX: minorX.filter(freeX),
            minorY: minorY.filter(freeY),
            gridX: xTicks.map(t => t.x).filter(freeX),
            gridY: yTicks.map(t => t.y).filter(freeY),
            frameSides: {
                top: !yLimitMarks.some(m => near(m.y, plot.t)),
                bottom: !yLimitMarks.some(m => near(m.y, plot.b)),
                left: !xLines.some(l => near(l.x, plot.l)),
                right: !xLines.some(l => near(l.x, plot.r)),
            },
        };
    };

    return {
        width, height, plot, xs, ys, units, fmtX, fmtY, xDecimals, yDecimals,
        series, markers, valueLabels, placement, endLabels,
        ...gridLayout(),
        yTicks, xTicks, yLimitMarks, xLimitMarks, xLines, xLineNotes, yLineNotes,
        probe: chart.probe?.field ? chart.probe : null,
        yRanges, xRanges, xRangeNotes, fillPolygons, legend: legend.items
    };
}

// ============================================================================
// Перекрестие и всплывающие значения
// ============================================================================
// Значение поля { X, Y, V, nc, nr } в точке (x, y) — билинейно; null вне поля
function fieldValueAt(field, x, y) {
    const { X, Y, V, nc, nr } = field || {};
    if (!X || !Y || !V || nc < 2 || nr < 2) return null;
    const find = (arr, n, v) => {
        if (v < arr[0] || v > arr[n - 1]) return -1;
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (arr[mid] <= v) lo = mid;
            else hi = mid;
        }
        return lo;
    };
    const c = find(X, nc, x), r = find(Y, nr, y);
    if (c < 0 || r < 0) return null;
    const sx = (x - X[c]) / ((X[c + 1] - X[c]) || 1);
    const sy = (y - Y[r]) / ((Y[r + 1] - Y[r]) || 1);
    const k = r * nc + c;
    const top = V[k] + sx * (V[k + 1] - V[k]);
    const bottom = V[k + nc] + sx * (V[k + nc + 1] - V[k + nc]);
    return top + sy * (bottom - top);
}

const HoverLayer = memo(function HoverLayer({ model, hover, palette }) {
    if (!hover) return null;
    const { plot, xs, ys, series, xDecimals, yDecimals, probe } = model;
    const xValue = xs.invert(hover.x);
    // Поле (сечение): координаты курсора и значение поля в этой точке, без точек на линиях
    const rows = probe
        ? []
        : series
            .filter(s => s.monotone)
            .map(s => ({ s, v: valueAtX(s.segments, xValue) }))
            .filter(r => r.v !== null);
    const crossColor = palette.text.primary;
    return (
        <g pointerEvents="none">
            <line x1={hover.x} x2={hover.x} y1={plot.t} y2={plot.b} stroke={crossColor} strokeWidth={0.75} opacity={0.45} />
            {(probe || !rows.length) && (
                <line x1={plot.l} x2={plot.r} y1={hover.y} y2={hover.y} stroke={crossColor} strokeWidth={0.75} opacity={0.45} />
            )}
            {/* Обычные графики: точки на кривых в позиции курсора (на графике зон — нет) */}
            {rows.map(({ s, v }) => (
                <circle key={s.index} cx={hover.x} cy={ys(v)} r={2.6} fill={seriesColorAt(s, xValue)} stroke={palette.background.paper} strokeWidth={1} />
            ))}
            <HoverReadout model={model} hover={hover} rows={rows} xValue={xValue} palette={palette} xDecimals={xDecimals} yDecimals={yDecimals} />
        </g>
    );
});

// Цвет градиента кривой в точке x (для точки под курсором и значка в табличке): линейно между
// соседними опорными цветами; цвета не в виде #rgb/#rrggbb — ближайший опорный
const parseHex = (c) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || "").trim());
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].split("").map(ch => ch + ch).join("") : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
};
export function gradientColorAt(stops, x) {
    if (!stops?.length) return null;
    if (x <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        const [x0, c0] = stops[i - 1], [x1, c1] = stops[i];
        if (x <= x1) {
            const t = x1 > x0 ? (x - x0) / (x1 - x0) : 0;
            const a = parseHex(c0), b = parseHex(c1);
            if (!a || !b) return t < 0.5 ? c0 : c1;
            return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(",")})`;
        }
    }
    return stops[stops.length - 1][1];
}
const seriesColorAt = (s, x) => (s.strokeGradient ? gradientColorAt(s.strokeGradient, x) : s.color);

function HoverReadout({ model, hover, rows, xValue, palette, xDecimals, yDecimals }) {
    const { plot, units, ys, probe } = model;
    const yValue = ys.invert(hover.y);
    let header;
    let lines;
    if (probe) {
        const v = fieldValueAt(probe.field, xValue, yValue);
        header = `${formatNumber(xValue, xDecimals + 1)} × ${formatNumber(yValue, yDecimals + 1)}${unitSuffix(units.x)}`;
        lines = [{ color: null, text: v === null ? "—" : `${formatNumber(v, probe.decimals ?? 1)}${probe.unit ?? ""}`, name: "" }];
    } else {
        header = `${formatNumber(xValue, xDecimals + 1)}${unitSuffix(units.x)}`;
        lines = rows.length
            ? rows.slice(0, 8).map(({ s, v }) => ({ color: seriesColorAt(s, xValue), text: `${formatNumber(v, yDecimals + 1)}${unitSuffix(units.y)}`, name: s.name }))
            : [{ color: null, text: `${formatNumber(yValue, yDecimals + 1)}${unitSuffix(units.y)}`, name: "" }];
    }
    const fs = TICK_FONT;
    const lineH = fs + 3;
    const nameMax = 22;
    const widthText = Math.max(
        textWidth(header, fs),
        ...lines.map(l => textWidth(`${l.text}  ${(l.name || "").slice(0, nameMax)}`, fs) + 10)
    );
    const boxW = widthText + 10;
    const boxH = lineH * (lines.length + 1) + 6;
    // справа от курсора, если влезает; иначе слева. Если слева упирается в левый край — снова справа
    // (правый край может обрезаться, левый — начало строк — всегда виден). Табличка всегда идёт за курсором
    const right = hover.x + 10;
    const left = hover.x - 10 - boxW;
    const bx = right + boxW <= plot.r || left < 0 ? right : left;
    const by = Math.max(plot.t + 2, Math.min(plot.b - boxH - 2, hover.y - boxH / 2));
    return (
        <g transform={`translate(${bx.toFixed(1)},${by.toFixed(1)})`} fontSize={fs}>
            <rect width={boxW} height={boxH} rx={3} fill={palette.background.paper} fillOpacity={0.82} stroke={palette.divider} />
            <text x={5} y={3 + lineH * 0.8} fill={palette.text.secondary} fontWeight={600}>{header}</text>
            {lines.map((l, i) => (
                <g key={i} transform={`translate(5,${3 + lineH * (i + 1.8)})`}>
                    {l.color && <rect x={0} y={-fs * 0.72} width={6} height={6} rx={1} fill={l.color} />}
                    <text x={l.color ? 10 : 0} y={0} fill={palette.text.primary} fontWeight={700}>
                        {l.text}
                        {l.name && <tspan fill={palette.text.secondary} fontWeight={400}>{`  ${l.name.length > nameMax ? l.name.slice(0, nameMax - 1) + "…" : l.name}`}</tspan>}
                    </text>
                </g>
            ))}
        </g>
    );
}

// ============================================================================
// Переключатель видов (chart.views): сегменты справа в строке заголовка
// ============================================================================
const VIEW_FONT = TICK_FONT;
const VIEW_PAD = 6;
const viewSegmentWidths = (views) => views.map(v => textWidth(v.label, VIEW_FONT) + 2 * VIEW_PAD);

function ViewSwitch({ views, active, onSelect, width, palette }) {
    const widths = viewSegmentWidths(views);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = width - 4 - total;
    return (
        <>
        <g className="no-print" fontSize={VIEW_FONT} role="radiogroup">
            <rect x={x} y={3} width={total} height={17} rx={3} fill="none" stroke={palette.divider} />
            {views.map((v, i) => {
                const x0 = x;
                x += widths[i];
                const isActive = v.key === active;
                const select = () => onSelect(v.key);
                return (
                    <g
                        key={v.key}
                        role="radio"
                        aria-checked={isActive}
                        tabIndex={0}
                        style={{ cursor: "pointer", outline: "none" }}
                        onClick={select}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(); } }}
                    >
                        <rect
                            x={x0 + 1} y={4} width={widths[i] - 2} height={15} rx={2.5}
                            fill={isActive ? alpha(palette.text.primary, palette.mode === "dark" ? 0.18 : 0.1) : "transparent"}
                        />
                        <text
                            x={x0 + widths[i] / 2} y={11.5} textAnchor="middle" dominantBaseline="central"
                            fill={isActive ? palette.text.primary : palette.text.secondary} fontWeight={isActive ? 700 : 400}
                        >
                            {v.label}
                        </text>
                    </g>
                );
            })}
        </g>
        {/* на бумаге переключать нечего — только название вида */}
        <text className="print-only" x={width - 4} y={11.5} fontSize={VIEW_FONT} fontWeight={700} textAnchor="end" dominantBaseline="central" fill={palette.text.primary}>
            {views.find((v) => v.key === active)?.label}
        </text>
        </>
    );
}

// ============================================================================
// Компонент
// ============================================================================
// framed=false — без собственной рамки (когда график уже в карточке)
const SvgLineChart = ({ chart, maxHeight, framed = true }) => {
    const { i18n } = useTranslation(); // при смене языка — новые подписи делений
    const theme = useTheme();
    const palette = theme.palette;
    const containerRef = useRef(null);
    const clipId = `plot-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [hover, setHover] = useState(null);
    const rafRef = useRef(0);
    const pendingHover = useRef(null);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return undefined;
        let frame = 0;
        const observer = new ResizeObserver(entries => {
            const box = entries[0]?.contentRect;
            if (!box?.width || !box?.height) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                setSize(prev => (Math.abs(prev.width - box.width) < 0.5 && Math.abs(prev.height - box.height) < 0.5
                    ? prev
                    : { width: Math.round(box.width), height: Math.round(box.height) }));
            });
        });
        observer.observe(el);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, []);

    useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

    // Виды графика (например, зоны для нагрева и для паузы): вид заменяет поля chart
    const views = Array.isArray(chart?.views) && chart.views.length > 1 ? chart.views : null;
    const [viewKey, setViewKey] = useState(null);
    const activeView = views ? (views.find(v => v.key === viewKey) || views.find(v => v.key === chart.defaultView) || views[0]) : null;
    const effectiveChart = useMemo(() => {
        if (!activeView) return chart;
        const { key, label, ...overrides } = activeView;
        return { ...chart, ...overrides };
    }, [chart, activeView]);
    const headerReserve = views ? viewSegmentWidths(views).reduce((a, b) => a + b, 0) + 12 : 0;

    const model = useMemo(
        () => (i18n.language && effectiveChart && size.width > 40 && size.height > 30
            ? buildChartModel(effectiveChart, size.width, size.height, palette, { headerReserve })
            : null),
        [effectiveChart, size.width, size.height, palette, headerReserve, i18n.language]
    );

    const height = maxHeight || 150;
    const borderColor = chart?.status?.type === "error"
        ? palette.error.main
        : chart?.status?.type === "warning" || chart?.status?.type === "warn"
            ? palette.warning.main
            : palette.divider;

    const onPointerMove = (e) => {
        if (!model) return;
        const rect = e.currentTarget.ownerSVGElement.getBoundingClientRect();
        const x = Math.max(model.plot.l, Math.min(model.plot.r, e.clientX - rect.left));
        const y = Math.max(model.plot.t, Math.min(model.plot.b, e.clientY - rect.top));
        pendingHover.current = { x, y };
        if (!rafRef.current) {
            rafRef.current = requestAnimationFrame(() => {
                rafRef.current = 0;
                setHover(pendingHover.current);
            });
        }
    };
    const onPointerLeave = () => {
        pendingHover.current = null;
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
        setHover(null);
    };

    const gridColor = palette.divider;
    const axisColor = palette.text.secondary;
    const haloColor = palette.background.paper;

    return (
        <Paper
            ref={containerRef}
            variant="outlined"
            sx={{
                borderColor,
                ...(framed ? {} : { border: 0, borderRadius: 0, bgcolor: "transparent" }),
                boxShadow: "none",
                width: "100%",
                // своя высота — переменной у блока вокруг (так на бумаге)
                height: `var(--chart-height, ${height}px)`,
                boxSizing: "border-box",
                overflow: "hidden",
                bgcolor: "background.paper",
                fontFamily: FONT_FAMILY,
                userSelect: "none",
                touchAction: "pan-y"
            }}
        >
            {model && (
                // обычно масштаб 1:1; при печати из меню браузера блок меняет ширину без перерисовки — тогда график вписывается в него целиком
                <svg
                    viewBox={`0 0 ${model.width} ${model.height}`}
                    height={model.height}
                    style={{ display: "block", width: "100%", fontFamily: FONT_FAMILY, fontVariantNumeric: "tabular-nums" }}
                    shapeRendering="geometricPrecision"
                    textRendering="optimizeLegibility"
                >
                    <defs>
                        <clipPath id={clipId}>
                            <rect x={model.plot.l} y={model.plot.t} width={model.plot.r - model.plot.l} height={model.plot.b - model.plot.t} />
                        </clipPath>
                        {model.series.filter(s => s.strokeGradient).map(s => {
                            const g = s.strokeGradient, x0 = g[0][0], x1 = g[g.length - 1][0];
                            return (
                                <linearGradient key={s.index} id={`${clipId}-g${s.index}`} gradientUnits="userSpaceOnUse"
                                                x1={model.xs(x0)} x2={model.xs(x1)} y1={0} y2={0}>
                                    {g.map(([x, c], i) => <stop key={i} offset={x1 > x0 ? (x - x0) / (x1 - x0) : 0} stopColor={c} />)}
                                </linearGradient>
                            );
                        })}
                    </defs>

                    {/* Фон области графика */}
                    <rect
                        x={model.plot.l} y={model.plot.t}
                        width={model.plot.r - model.plot.l} height={model.plot.b - model.plot.t}
                        fill={alpha(palette.text.primary, palette.mode === "dark" ? 0.025 : 0.012)}
                    />

                    {/* Диапазоны */}
                    {model.yRanges.map(r => (
                        <rect key={r.key} x={model.plot.l} y={r.y} width={model.plot.r - model.plot.l} height={r.h} fill={r.color} opacity={r.opacity} />
                    ))}
                    {model.xRanges.map(r => (
                        <rect key={r.key} x={r.x} y={model.plot.t} width={r.w} height={model.plot.b - model.plot.t} fill={r.color} opacity={r.opacity} />
                    ))}

                    {/* Сетка: мелкая и основная */}
                    <path
                        d={model.minorX.map(x => `M${x.toFixed(1)} ${model.plot.t}V${model.plot.b}`).join("") +
                            model.minorY.map(y => `M${model.plot.l} ${y.toFixed(1)}H${model.plot.r}`).join("")}
                        stroke={gridColor} strokeWidth={0.5} opacity={0.35} fill="none"
                    />
                    <path
                        d={model.gridX.map(x => `M${x.toFixed(1)} ${model.plot.t}V${model.plot.b}`).join("") +
                            model.gridY.map(y => `M${model.plot.l} ${y.toFixed(1)}H${model.plot.r}`).join("")}
                        stroke={gridColor} strokeWidth={0.75} fill="none"
                    />

                    {/* Заливки областей (изотермы) */}
                    <g clipPath={`url(#${clipId})`} pointerEvents="none">
                        {model.fillPolygons.map(p => (
                            <path key={p.key} d={p.d} fill={p.color} fillOpacity={p.opacity} fillRule="nonzero" stroke="none" />
                        ))}
                    </g>

                    {/* Линии пределов */}
                    {model.yLimitMarks.map((m, i) => (
                        <line key={`yl-${i}`} x1={model.plot.l} x2={model.plot.r} y1={m.y} y2={m.y} stroke={m.color} strokeWidth={1} strokeDasharray="5 3" opacity={0.75} />
                    ))}
                    {model.xLines.map((l, i) => (
                        <line
                            key={`xl-${i}`} x1={l.x} x2={l.x} y1={model.plot.t} y2={model.plot.b}
                            stroke={l.color || axisColor} strokeWidth={l.lineWidth || 1}
                            strokeDasharray={l.dashArray || "5 3"} opacity={isNum(l.opacity) ? l.opacity : 0.75}
                        />
                    ))}

                    {/* Кривые */}
                    <g clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
                        {model.series.map(s => (
                            <path key={`s-${s.index}`} d={s.path} stroke={s.strokeGradient ? `url(#${clipId}-g${s.index})` : s.color} strokeWidth={s.lineWidth} opacity={s.opacity} strokeDasharray={s.dashArray || undefined} />
                        ))}
                        {model.series.map(s => s.dots && (
                            <g key={`d-${s.index}`}>
                                <path d={s.dots} stroke={s.strokeGradient ? `url(#${clipId}-g${s.index})` : s.color} strokeWidth={Math.max(1.6, s.lineWidth * 1.6)} opacity={s.opacity * DOT_OPACITY} />
                                {theme.palette.mode === "light" && (
                                    <path d={s.dots} stroke="#fff" strokeWidth={Math.max(1.6, s.lineWidth * 1.6) * DOT_INNER_FRACTION} opacity={s.opacity * DOT_OPACITY} />
                                )}
                            </g>
                        ))}
                    </g>

                    {/* Рамка (без сторон, совпадающих с линией предела) */}
                    <path
                        d={[
                            model.frameSides.top && `M${model.plot.l} ${model.plot.t}H${model.plot.r}`,
                            model.frameSides.right && `M${model.plot.r} ${model.plot.t}V${model.plot.b}`,
                            model.frameSides.bottom && `M${model.plot.r} ${model.plot.b}H${model.plot.l}`,
                            model.frameSides.left && `M${model.plot.l} ${model.plot.b}V${model.plot.t}`,
                        ].filter(Boolean).join("")}
                        fill="none" stroke={axisColor} strokeOpacity={0.55} strokeWidth={0.75} strokeLinecap="square"
                    />

                    {/* Деления и подписи осей */}
                    <g fontSize={TICK_FONT} fill={axisColor}>
                        {model.yTicks.map(t => !t.hidden && (
                            <text key={`yt-${t.value}`} x={model.plot.l - 4} y={t.y} textAnchor="end" dominantBaseline="central">{t.text}</text>
                        ))}
                        {model.xTicks.map(t => !t.hidden && (
                            <text key={`xt-${t.value}`} x={t.x} y={model.plot.b + 4} textAnchor="middle" dominantBaseline="hanging">{t.text}</text>
                        ))}
                    </g>
                    <g fontSize={TICK_FONT} fontWeight={700}>
                        {model.yLimitMarks.map((m, i) => (
                            <text key={`ylt-${i}`} x={model.plot.l - 4} y={m.labelY} textAnchor="end" dominantBaseline="central" fill={m.color}>{m.text}</text>
                        ))}
                        {model.xLimitMarks.map((m, i) => (
                            <text key={`xlt-${i}`} x={m.labelX} y={m.labelY ?? model.plot.b + 4} textAnchor="middle" dominantBaseline="hanging" fill={m.color} fontWeight={m.bold ? 700 : 400}>{m.text}</text>
                        ))}
                    </g>

                    {/* Пометки на линиях */}
                    <g fontSize={TICK_FONT} fontWeight={600} stroke={haloColor} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">
                        {model.xRangeNotes.map(n => (
                            <text key={n.key} x={n.x} y={model.plot.t + 3} textAnchor="middle" dominantBaseline="hanging" fill={n.color}>{n.text}</text>
                        ))}
                        {model.xLineNotes.map(n => (
                            <text key={n.key} x={n.anchor === "end" ? n.x - 3 : n.x + 3} y={model.plot.t + 3} textAnchor={n.anchor} dominantBaseline="hanging" fill={n.color}>{n.text}</text>
                        ))}
                        {model.yLineNotes.map(n => (
                            <text key={n.key} x={model.plot.r - 3} y={n.y - 2} textAnchor="end" fill={n.color}>{n.text}</text>
                        ))}
                    </g>

                    {/* Маркеры экстремумов и концов */}
                    {model.markers.map(m => (
                        <circle key={m.key} cx={m.x} cy={m.y} r={m.r} fill={m.fill} stroke={haloColor} strokeWidth={1} opacity={m.opacity} />
                    ))}

                    {/* Подписи значений с выносками */}
                    <g fontSize={VALUE_FONT} fontWeight={700}>
                        {model.valueLabels.map(l => {
                            const p = model.placement.get(l.key);
                            if (!p) return null;
                            return (
                                <text
                                    key={l.key}
                                    x={p.cx} y={p.cy} textAnchor="middle" dominantBaseline="central" fill={l.color} opacity={l.opacity}
                                    stroke={haloColor} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round"
                                >
                                    {l.text}
                                </text>
                            );
                        })}
                    </g>

                    {/* Значения на концах кривых (справа от рамки) */}
                    <g fontSize={VALUE_FONT} fontWeight={700}>
                        {model.endLabels.map(l => (
                            <text key={l.key} x={l.x} y={l.y} dominantBaseline="central" fill={l.color} opacity={l.opacity}>{l.text}</text>
                        ))}
                    </g>

                    {views && (
                        <ViewSwitch views={views} active={activeView.key} onSelect={setViewKey} width={model.width} palette={palette} />
                    )}

                    {model.legend.length > 0 && (
                        <g fontSize={TICK_FONT} fill={axisColor}>
                            {model.legend.map((it, i) => (
                                <g key={`lg-${i}`} transform={`translate(${it.x},${6 + it.row * LEGEND_ROW_HEIGHT})`}>
                                    {it.line ? (
                                        <line x1={0} x2={LEGEND_LINE} y1={LEGEND_BOX / 2} y2={LEGEND_BOX / 2} stroke={it.color}
                                            strokeWidth={it.lineWidth || 1.5} strokeDasharray={it.dashArray || undefined} />
                                    ) : (
                                        <rect width={LEGEND_BOX} height={LEGEND_BOX} rx={1.5} fill={it.color} fillOpacity={isNum(it.opacity) ? it.opacity : 1}
                                            stroke={it.stroke || it.color} strokeOpacity={0.9} strokeWidth={it.dashArray ? 1 : 0.75}
                                            strokeDasharray={it.dashArray || undefined} />
                                    )}
                                    <text x={legendMark(it) + 3} y={LEGEND_BOX / 2} dominantBaseline="central" fill={it.textColor || undefined}>{it.label}</text>
                                </g>
                            ))}
                        </g>
                    )}

                    <HoverLayer model={model} hover={hover} palette={palette} />

                    {/* Область захвата указателя */}
                    <rect
                        x={model.plot.l} y={model.plot.t}
                        width={model.plot.r - model.plot.l} height={model.plot.b - model.plot.t}
                        fill="transparent"
                        style={{ cursor: "crosshair" }}
                        onPointerMove={onPointerMove}
                        onPointerDown={onPointerMove}
                        onPointerLeave={onPointerLeave}
                    />
                </svg>
            )}
        </Paper>
    );
};

SvgLineChart.displayName = "SvgLineChart";
export default memo(SvgLineChart);
