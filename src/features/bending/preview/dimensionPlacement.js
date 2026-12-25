import { ANNOTATION_LINE_WIDTH, FONT_SIZE } from "./svgConstants";

// Размеры на чертеже профиля по DIN EN ISO 129-1:
//   длина полки — выносные линии от концов размерной грани, размерная линия
//                 параллельно полке, стрелки на концах, текст над размерной линией;
//                 если полка короткая — стрелки снаружи, текст за концом;
//   угол гиба   — размерная дуга со стрелками, упирающимися в грани, текст снаружи дуги, по касательной к ней.
// Все тексты читаются снизу или справа.
//
// Для каждого размера перебираются варианты (отступ размерной линии, положение текста,
// радиус дуги и т.д.). Цена варианта: наезд текста и размерных линий на профиль,
// пересечения с другими размерами, удаление от детали, неоднозначность.
// Выбор — жадно с самых «зажатых», затем проходы улучшения: по одному размеру и, где два размера мешают
// друг другу, парой.

const COST = {
    labelOverlap: 4000,    // × доля наложения текстов
    labelOverlapAny: 600,  // тексты вообще пересекаются
    textOnLine: 400,       // × длина линии под текстом / кегль
    dimCrossesPart: 250,   // размерная линия пересекает контур детали
    extCrossesPart: 120,   // выносная линия пересекает контур детали
    dimCrossesDim: 200,    // размерные линии двух размеров пересекаются
    extCrossesDim: 100,    // выносная линия пересекает размерную линию другого размера
    extCrossesArc: 30,     // выносная линия пересекает дугу угла: на чертежах это обычно
    extCrossesExt: 40,     // выносные линии двух размеров пересекаются
    arrowOnLine: 700,      // стрелка лежит на линии другого размера (сливается с ней)
    ambiguous: 60,         // текст ближе к чужому элементу, чем к своему
    acrossSheet: 15,       // размер внутренней грани вынесен через толщину листа наружу
    offsetStep: 5,         // каждая ступень удаления размерной линии от детали
    closeToPart: 10,       // тесный чертёж: линия или дуга ближе к детали, чем принято
    textShift: 6,          // текст сдвинут от середины размерной линии
    textOutside: 12,       // текст вынесен за стрелку (короткий размер)
    angleTurn: 3,          // текст угла повёрнут от биссектрисы (за 15°)
    angleRadiusStep: 4,    // каждая ступень увеличения радиуса дуги (половина NEXT_LINE)
    angleBeyondLeg: 60     // дуга угла выходит за короткую полку: нужно продолжение грани
};

const PAD_RATIO = 0.15;    // запас вокруг текста, доля кегля
// Стрелка — закрашенная, 15°, длиной в 10 толщин размерной линии; размеры — в долях кегля
export const ARROW_LENGTH = (10 * ANNOTATION_LINE_WIDTH) / FONT_SIZE;
export const ARROW_WIDTH = ARROW_LENGTH * Math.tan((7.5 * Math.PI) / 180); // полуширина основания
// Миллиметр бумажного чертежа в долях кегля: цифры на нём высотой 3,5 мм, на экране — 0.71 кегля
const SHEET_MM = 0.71 / 3.5;
const FIRST_LINE = 10 * SHEET_MM; // от детали до первой размерной линии
const NEXT_LINE = 7 * SHEET_MM;   // между размерными линиями; ближе к детали размерную линию не ставят
const MIN_ARC = 5 * SHEET_MM;     // наименьший радиус дуги угла
const OVERSHOOT = 2 * SHEET_MM;   // выход выносной линии за размерную
export const CONTOUR_GAP = 1.5 * SHEET_MM; // зазор между контуром детали и тонкими линиями

// --- геометрия --------------------------------------------------------------

// Длина части отрезка внутри прямоугольника с центром в начале и полуразмерами hw × hh
export function clipLength(x1, y1, x2, y2, hw, hh) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 + hw, hw - x1, y1 + hh, hh - y1];
    for (let i = 0; i < 4; i++) {
        if (p[i] === 0) {
            if (q[i] < 0) return 0;
        } else {
            const r = q[i] / p[i];
            if (p[i] < 0) {
                if (r > t1) return 0;
                if (r > t0) t0 = r;
            } else {
                if (r < t0) return 0;
                if (r < t1) t1 = r;
            }
        }
    }
    return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

const makeBox = (x, y, w, h, angleDeg, pad) => {
    const r = angleDeg * Math.PI / 180;
    return { x, y, hw: w / 2 + pad, hh: h / 2 + pad, c: Math.cos(r), s: Math.sin(r) };
};

function segmentInBox(box, p, q) {
    const ax = p.x - box.x, ay = p.y - box.y, bx = q.x - box.x, by = q.y - box.y;
    const x1 = ax * box.c + ay * box.s, y1 = -ax * box.s + ay * box.c;
    const x2 = bx * box.c + by * box.s, y2 = -bx * box.s + by * box.c;
    return clipLength(x1, y1, x2, y2, box.hw, box.hh);
}

function boxOverlap(A, B) {
    const axes = [[A.c, A.s], [-A.s, A.c], [B.c, B.s], [-B.s, B.c]];
    const dx = B.x - A.x, dy = B.y - A.y;
    let minRatio = Infinity;
    for (const [ux, uy] of axes) {
        const ra = A.hw * Math.abs(A.c * ux + A.s * uy) + A.hh * Math.abs(-A.s * ux + A.c * uy);
        const rb = B.hw * Math.abs(B.c * ux + B.s * uy) + B.hh * Math.abs(-B.s * ux + B.c * uy);
        const pen = ra + rb - Math.abs(dx * ux + dy * uy);
        if (pen <= 0) return 0;
        minRatio = Math.min(minRatio, pen / (2 * Math.min(ra, rb)));
    }
    return Math.min(1, minRatio);
}

// Габарит варианта размера: текст, линии и стрелки
function candidateBounds(c, box) {
    const rx = Math.abs(box.c) * box.hw + Math.abs(box.s) * box.hh;
    const ry = Math.abs(box.s) * box.hw + Math.abs(box.c) * box.hh;
    const out = { minX: c.x - rx, maxX: c.x + rx, minY: c.y - ry, maxY: c.y + ry };
    const include = (q, pad) => {
        out.minX = Math.min(out.minX, q.x - pad);
        out.maxX = Math.max(out.maxX, q.x + pad);
        out.minY = Math.min(out.minY, q.y - pad);
        out.maxY = Math.max(out.maxY, q.y + pad);
    };
    for (const [p, q] of c.lines) { include(p, 0); include(q, 0); }
    for (const ar of c.arrows) include(ar.tip, ar.len + ar.half);
    return out;
}

const apart = (a, b) => a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY;

function segmentsCross(p1, p2, p3, p4) {
    const d1 = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
    const d2 = (p2.x - p1.x) * (p4.y - p1.y) - (p2.y - p1.y) * (p4.x - p1.x);
    const d3 = (p4.x - p3.x) * (p1.y - p3.y) - (p4.y - p3.y) * (p1.x - p3.x);
    const d4 = (p4.x - p3.x) * (p2.y - p3.y) - (p4.y - p3.y) * (p2.x - p3.x);
    return d1 * d2 < 0 && d3 * d4 < 0;
}

function pointSegmentDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });

// На каком расстоянии от вершины вдоль n кончается соседняя грань (vertex → next), если она идёт вдоль n:
// там выносной линией служит сам контур. Иначе 0
function faceAlong(vertex, next, n) {
    const dx = next.x - vertex.x, dy = next.y - vertex.y;
    const len = Math.hypot(dx, dy);
    return dx * n.x + dy * n.y > len * (1 - 1e-6) ? len : 0;
}

// --- варианты размера длины ---------------------------------------------------

function shelfCandidates(d) {
    const out = [];
    const { u, length, w, h, fontSize } = d;
    const [f0, f1] = d.segment;
    // Порядок концов по направлению текста u (f0 → f1 может идти против u)
    const sameDir = (f1.x - f0.x) * u.x + (f1.y - f0.y) * u.y >= 0;
    const p0 = sameDir ? f0 : f1;
    const p1 = sameDir ? f1 : f0;
    const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };

    const arrowL = ARROW_LENGTH * fontSize;
    // у гиба выносная линия выходит из вершины — пересечения продолжений граней (без зазора)
    // концы полки: вершина соседней полки за гибом и ближайшая к вершине точка скругления (у торца их нет)
    const ends = sameDir ? d.ends : [d.ends[1], d.ends[0]];
    const gap = CONTOUR_GAP * fontSize;
    const extOver = OVERSHOOT * fontSize;    // выход выносной линии за размерную
    const textGap = 0.2 * fontSize;      // зазор между размерной линией и текстом
    const arrowsInside = length >= 2.6 * arrowL;

    // Положения текста вдоль размерной линии
    const room = Math.max(0, (length - w) / 2 - (arrowsInside ? arrowL : 0));
    const shifts = [];
    if (length >= w + (arrowsInside ? 2 * arrowL : 0)) {
        shifts.push({ t: 0, cost: 0 });
        if (room > 0.1 * w) shifts.push({ t: room, cost: COST.textShift }, { t: -room, cost: COST.textShift });
    }
    const outside = length / 2 + (arrowsInside ? 0 : 1.6 * arrowL) + textGap * 2 + w / 2;
    shifts.push({ t: outside, cost: COST.textOutside }, { t: -outside, cost: COST.textOutside });

    // Текст всегда стоит низом к размерной линии (над ней в системе чтения текста).
    // «Верх» текста — нормаль слева от направления чтения u; если наружная нормаль n
    // смотрит в «низ» текста, текст встаёт между размерной линией и деталью
    // (расстояния до неё и между линиями больше высоты текста)
    const up = { x: u.y, y: -u.x };

    const offsets = [
        { D0: NEXT_LINE * fontSize, cost: COST.closeToPart },
        ...[0, 1, 2].map((k) => ({ D0: (FIRST_LINE + k * NEXT_LINE) * fontSize, cost: k * COST.offsetStep }))
    ];
    // Размерная линия — со стороны размерной грани или, через толщину листа, с противоположной:
    // так внутренние размеры выносятся наружу и не пересекаются внутри профиля
    const sides = [{ n: d.n, sheet: 0, cost: 0 }, { n: { x: -d.n.x, y: -d.n.y }, sheet: d.thickness, cost: COST.acrossSheet }];
    sides.forEach(({ n, sheet, cost: sideCost }) => offsets.forEach(({ D0, cost: offsetCost }) => {
        const textBelowLine = up.x * n.x + up.y * n.y < 0;
        const D = sheet + D0;
        const extensionLine = (vertex, { next, rounding }) => {
            // Между контуром и линией — всегда один и тот же зазор. Вершина скруглённого гиба сама отстоит от
            // контура: если дальше зазора, линия идёт прямо от неё
            let from = (next ? faceAlong(vertex, next, n) : sheet) + gap;
            if (rounding) {
                const ahead = (rounding.x - vertex.x) * n.x + (rounding.y - vertex.y) * n.y;
                if (ahead > 0) from = Math.max(from, ahead + gap);
                else if (from === gap && Math.hypot(rounding.x - vertex.x, rounding.y - vertex.y) >= gap) from = 0;
            }
            const to = D + extOver;
            return from < to ? [add(vertex, n, from), add(vertex, n, to)] : null;
        };
        const a0 = add(p0, n, D);
        const a1 = add(p1, n, D);
        const extLines = [extensionLine(p0, ends[0]), extensionLine(p1, ends[1])].filter(Boolean);
        for (const sh of shifts) {
            const isOutside = Math.abs(sh.t) > length / 2;
            // Размерная линия; при стрелках снаружи и вынесенном тексте — продлевается под текст
            let lineStart = a0;
            let lineEnd = a1;
            if (!arrowsInside) {
                lineStart = add(a0, u, -1.6 * arrowL);
                lineEnd = add(a1, u, 1.6 * arrowL);
            }
            if (isOutside) {
                if (sh.t > 0) lineEnd = add(a1, u, sh.t - length / 2 + w / 2);
                else lineStart = add(a0, u, sh.t + length / 2 - w / 2);
            }
            const text = add(add(mid, n, textBelowLine ? D - textGap - h / 2 : D + textGap + h / 2), u, sh.t);
            out.push({
                x: text.x,
                y: text.y,
                cost: sideCost + offsetCost + sh.cost,
                lines: [...extLines, [lineStart, lineEnd]],
                dimLine: [lineStart, lineEnd],
                extLines,
                reach: [add(mid, n, sheet), add(mid, n, D)],
                arrows: (arrowsInside
                    ? [{ tip: a0, dir: { x: -u.x, y: -u.y } }, { tip: a1, dir: u }]
                    : [{ tip: a0, dir: u }, { tip: a1, dir: { x: -u.x, y: -u.y } }]
                ).map((ar) => ({ ...ar, len: arrowL, half: ARROW_WIDTH * fontSize }))
            });
        }
    }));
    return out;
}

// --- варианты размера угла ---------------------------------------------------

function angleCandidates(d) {
    const out = [];
    const { vertex, u1, u2, b, halfOpening, legs, h, fontSize } = d;
    const textGap = 0.2 * fontSize;
    const arrowL = ARROW_LENGTH * fontSize;
    const at = (center, ang, r) => ({ x: center.x + Math.cos(ang) * r, y: center.y + Math.sin(ang) * r });

    const a1 = Math.atan2(u1.y, u1.x);
    let delta = Math.atan2(u2.y, u2.x) - a1;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    const a2 = a1 + delta;
    const dirSign = Math.sign(delta) || 1;

    // Стрелки стоят на прямых частях граней: дуга размера — не ближе конца скругления гиба
    const straight = d.tangent + ARROW_WIDTH * fontSize;
    const usualR = Math.max(NEXT_LINE * fontSize, straight);
    const closeR = Math.max(MIN_ARC * fontSize, straight);
    const radii = [0, 1, 2].map((i) => ({ R: usualR + i * 0.5 * NEXT_LINE * fontSize, radiusCost: i * COST.angleRadiusStep }));
    if (closeR < usualR) radii.push({ R: closeR, radiusCost: COST.closeToPart });

    // Дуга радиуса R: линия, стрелки и продолжения граней, если полка короче радиуса
    const arcAt = (R) => {
        const arrowAngle = arrowL / R;
        // Стрелки внутрь дуги, если она достаточно длинная; иначе — снаружи
        const inside = Math.abs(delta) * R >= 2.6 * arrowL;
        // Стрелки изогнуты по дуге: остриё на конце дуги, тело уходит вдоль неё (внутрь или наружу)
        const curved = (tipAngle, bodySign) => ({
            tip: at(vertex, tipAngle, R),
            dir: { x: Math.sin(tipAngle) * bodySign, y: -Math.cos(tipAngle) * bodySign },
            len: arrowL,
            half: ARROW_WIDTH * fontSize,
            arc: { cx: vertex.x, cy: vertex.y, r: R, tipAngle, sweep: bodySign * arrowAngle }
        });
        const bodySign = inside ? dirSign : -dirSign;
        const tail = inside ? 0 : 1.8 * arrowAngle; // при стрелках снаружи дуга продолжается за концы
        const from = a1 - dirSign * tail;
        const span = delta + 2 * dirSign * tail;
        const steps = Math.max(8, Math.ceil(Math.abs(span) / 0.08));
        const arcLine = Array.from({ length: steps + 1 }, (_, k) => at(vertex, from + (span * k) / steps, R));
        const extLines = [[u1, legs[0]], [u2, legs[1]]]
            .filter(([, leg]) => leg < R)
            .map(([u, leg]) => [add(vertex, u, Math.min(leg + CONTOUR_GAP * fontSize, R)), add(vertex, u, R + OVERSHOOT * fontSize)]);
        return {
            arrows: [curved(a1, bodySign), curved(a2, -bodySign)],
            lines: [...arcLine.slice(1).map((q, k) => [arcLine[k], q]), ...extLines],
            extLines,
            path: [
                arcLine.map((q, k) => `${k ? "L" : "M"} ${q.x} ${q.y}`).join(" "),
                ...extLines.map(([p, q]) => `M ${p.x} ${p.y} L ${q.x} ${q.y}`)
            ].join(" "),
            cost: extLines.length * COST.angleBeyondLeg
        };
    };

    for (const k of [0, 1, -1, 2, -2, 3, -3]) {
        const phi = (k * 15 * Math.PI) / 180;
        const room = halfOpening - Math.abs(phi); // от направления текста до ближайшей грани
        if (room < 0.12) continue;
        const dir = {
            x: b.x * Math.cos(phi) - b.y * Math.sin(phi),
            y: b.x * Math.sin(phi) + b.y * Math.cos(phi)
        };
        // Текст по касательной к дуге, читается снизу или справа
        let angle = Math.atan2(dir.x, -dir.y) * 180 / Math.PI;
        if (angle >= 90 - 1e-6) angle -= 180;
        else if (angle < -90 - 1e-6) angle += 180;
        // значение — всегда снаружи дуги; дуга — у самого гиба
        for (const { R, radiusCost } of radii) {
            const arc = arcAt(R);
            const r = R + textGap + h / 2;
            out.push({
                ...arc,
                x: vertex.x + dir.x * r,
                y: vertex.y + dir.y * r,
                angle,
                cost: arc.cost + Math.abs(k) * COST.angleTurn + radiusCost,
                dimLine: null
            });
        }
    }
    return out;
}

// --- размещение -------------------------------------------------------------

/**
 * @param {Array<{layer: {a, b, dimensions}, priority: number, background?: boolean}>} layers
 * Слои с background: true («призрак») — фон: размеры остальных слоёв их не учитывают,
 * а сами они размещаются после и обходят всё уже нарисованное.
 * refine: false — быстрая расстановка без улучшения парами (для подбора масштаба).
 * Записывает в каждый запрос d.placed = { x, y, angle, lines, arrows, path? }.
 */
export function placeDimensions(layers, refine = true) {
    const foreground = layers.filter((l) => !l.background);
    const background = layers.filter((l) => l.background);
    const fixed = solveLayers(foreground, foreground, [], refine);
    if (background.length) solveLayers(background, layers, fixed, refine);
}

// Размещение размеров слоёв targets; контур и элементы для проверок — из context;
// fixed — уже размещённые размеры (неподвижные препятствия)
function solveLayers(targets, context, fixed, refine) {
    const items = [];
    const partLines = [];
    const shelfSegments = [];
    const angleVertices = [];

    for (const { layer } of context) {
        const { a, b } = layer;
        for (let i = 0; i < a.length - 1; i++) partLines.push([a[i], a[i + 1]], [b[i], b[i + 1]]);
        if (a.length) partLines.push([a[0], b[0]], [a[a.length - 1], b[b.length - 1]]);
        for (const d of layer.dimensions) {
            if (d.kind === "angle") angleVertices.push(d.vertex);
            else shelfSegments.push(d.segment);
        }
    }
    for (const { layer, priority } of targets) {
        for (const d of layer.dimensions) items.push({ d, priority });
    }
    if (!items.length) return [];

    for (const it of items) {
        const { d } = it;
        const pad = d.fontSize * PAD_RATIO;
        const raw = d.kind === "shelf" ? shelfCandidates(d) : angleCandidates(d);
        it.cands = raw.map((c) => {
            const box = makeBox(c.x, c.y, d.w, d.h, c.angle ?? d.angle, pad);
            let cost = c.cost;
            let under = 0;
            for (const [p, q] of partLines) under += segmentInBox(box, p, q);
            cost += (under / d.fontSize) * COST.textOnLine;
            for (const [p, q] of partLines) {
                if (c.dimLine && segmentsCross(c.dimLine[0], c.dimLine[1], p, q)) cost += COST.dimCrossesPart;
                // от своих граней линии размера начинаются, а вынесенного через толщину — и пересекают их
                if (d.segment && [d.segment, d.opposite].some(([f0, f1]) => p === f0 && q === f1)) continue;
                for (const e of c.extLines) if (segmentsCross(e[0], e[1], p, q)) cost += COST.extCrossesPart;
                // между полкой и её размерной линией — другая часть детали: размер читается как чужой
                if (c.reach && segmentsCross(c.reach[0], c.reach[1], p, q)) cost += COST.dimCrossesPart;
            }
            if (d.kind === "angle") {
                const own = Math.hypot(c.x - d.vertex.x, c.y - d.vertex.y);
                if (angleVertices.some((v) => v !== d.vertex && Math.hypot(c.x - v.x, c.y - v.y) < own * 0.9)) cost += COST.ambiguous;
            } else {
                const own = pointSegmentDistance(c, d.segment[0], d.segment[1]);
                if (shelfSegments.some((s) => s !== d.segment && pointSegmentDistance(c, s[0], s[1]) < own * 0.85)) cost += COST.ambiguous;
            }
            // Прямоугольники стрелок (вдоль направления стрелки)
            const arrowBoxes = c.arrows.map((ar) => {
                const cx = ar.tip.x - ar.dir.x * ar.len / 2;
                const cy = ar.tip.y - ar.dir.y * ar.len / 2;
                return makeBox(cx, cy, ar.len, ar.half * 2, Math.atan2(ar.dir.y, ar.dir.x) * 180 / Math.PI, ar.half * 0.5);
            });
            return { ...c, box, arrowBoxes, cost, bounds: candidateBounds(c, box), extPoints: new Set(c.extLines.map((l) => l[0])) };
        }).sort((p, q) => p.cost - q.cost);
    }

    // Попарная цена: тексты, текст на чужих размерных линиях, пересечение размерных линий
    const pairCost = (A, B, fsA, fsB) => {
        if (apart(A.bounds, B.bounds)) return 0;
        let c = 0;
        const ov = boxOverlap(A.box, B.box);
        if (ov > 0) c += COST.labelOverlapAny + ov * COST.labelOverlap;
        let under = 0;
        for (const [p, q] of B.lines) under += segmentInBox(A.box, p, q);
        for (const [p, q] of A.lines) under += segmentInBox(B.box, p, q);
        c += (under / Math.min(fsA, fsB)) * COST.textOnLine;
        for (const [p, q] of A.lines) {
            for (const [r, s] of B.lines) {
                if (!segmentsCross(p, q, r, s)) continue;
                const ext = A.extPoints.has(p) + B.extPoints.has(r);
                const arc = (A.path && !A.extPoints.has(p)) || (B.path && !B.extPoints.has(r));
                c += ext === 2 ? COST.extCrossesExt : ext === 0 ? COST.dimCrossesDim : arc ? COST.extCrossesArc : COST.extCrossesDim;
            }
        }
        // Стрелка на чужой линии или на чужой стрелке — сливается
        const arrowHits = (boxes, lines, otherBoxes) => {
            let hits = 0;
            for (const ab of boxes) {
                let len = 0;
                for (const [p, q] of lines) len += segmentInBox(ab, p, q);
                if (len > 0) hits += Math.min(1, len / (2 * ab.hw));
                for (const ob of otherBoxes) if (boxOverlap(ab, ob) > 0) hits += 1;
            }
            return hits;
        };
        c += (arrowHits(A.arrowBoxes, B.lines, B.arrowBoxes) + arrowHits(B.arrowBoxes, A.lines, [])) * COST.arrowOnLine;
        return c;
    };

    // Цена пары вариантов нужна много раз — считается один раз
    const pairCache = new Map();
    const itemsCost = (i, k, j, l) => {
        if (i > j) return itemsCost(j, l, i, k);
        const key = `${i},${k},${j},${l}`;
        let c = pairCache.get(key);
        if (c === undefined) {
            c = pairCost(items[i].cands[k], items[j].cands[l], items[i].d.fontSize, items[j].d.fontSize);
            pairCache.set(key, c);
        }
        return c;
    };
    for (const it of items) {
        for (const c of it.cands) for (const f of fixed) c.cost += pairCost(c, f.cand, it.d.fontSize, f.fontSize);
        it.cands.sort((p, q) => p.cost - q.cost);
    }

    const choice = new Array(items.length).fill(-1);
    // limit — дальше можно не считать: вариант уже дороже найденного
    const costOf = (i, k, except = -1, limit = Infinity) => {
        let c = items[i].cands[k].cost;
        for (let j = 0; j < items.length && c < limit; j++) {
            if (j !== i && j !== except && choice[j] >= 0) c += itemsCost(i, k, j, choice[j]);
        }
        return c;
    };
    const best = (i) => {
        let bk = 0;
        let bc = Infinity;
        // варианты — по возрастанию собственной цены: дальше дешевле не будет
        for (let k = 0; k < items[i].cands.length && items[i].cands[k].cost < bc; k++) {
            const c = costOf(i, k, -1, bc);
            if (c < bc - 1e-9) {
                bc = c;
                bk = k;
            }
        }
        return { k: bk, c: bc };
    };
    // Лучшая пара вариантов двух мешающих друг другу размеров при неподвижных остальных
    const improvePair = (i, j) => {
        let bc = costOf(i, choice[i], j) + costOf(j, choice[j], i) + itemsCost(i, choice[i], j, choice[j]) - 1e-6;
        const costs = (a, b) => {
            const out = [];
            const { cands } = items[a];
            const limit = bc - items[b].cands[0].cost;
            for (let k = 0; k < cands.length && cands[k].cost < limit; k++) {
                const c = costOf(a, k, b, limit);
                if (c < limit) out.push({ k, c });
            }
            return out.sort((p, q) => p.c - q.c);
        };
        const ci = costs(i, j);
        const cj = costs(j, i);
        if (!ci.length || !cj.length) return false;
        let found = null;
        for (const p of ci) {
            if (p.c + cj[0].c >= bc) break;
            for (const q of cj) {
                if (p.c + q.c >= bc) break;
                const c = p.c + q.c + itemsCost(i, p.k, j, q.k);
                if (c < bc) {
                    bc = c;
                    found = [p.k, q.k];
                }
            }
        }
        if (found) [choice[i], choice[j]] = found;
        return Boolean(found);
    };

    const freeCount = items.map((it) => it.cands.filter((c) => c.cost < it.cands[0].cost + 20).length);
    const order = items.map((_, i) => i).sort((p, q) => freeCount[p] - freeCount[q] || items[q].priority - items[p].priority);
    for (const i of order) choice[i] = best(i).k;
    for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (const i of order) {
            const cur = costOf(i, choice[i]);
            const b = best(i);
            if (b.c < cur - 1e-6) {
                choice[i] = b.k;
                changed = true;
            }
        }
        for (let i = 0; refine && i < items.length; i++) {
            for (let j = i + 1; j < items.length; j++) {
                if (itemsCost(i, choice[i], j, choice[j]) >= COST.extCrossesDim && improvePair(i, j)) changed = true;
            }
        }
        if (!changed) break;
    }

    return items.map((it, i) => {
        const c = it.cands[choice[i]];
        it.d.placed = { x: c.x, y: c.y, lines: c.lines, arrows: c.arrows, path: c.path, angle: c.angle ?? it.d.angle };
        return { cand: c, fontSize: it.d.fontSize };
    });
}
