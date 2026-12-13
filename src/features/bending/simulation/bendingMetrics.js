// Pure derived metrics used by the preview UI. Units match the original formulas.

export const calculateMass = (blankLength, width, thickness, density) => {
    if (
        Number.isFinite(blankLength) &&
        Number.isFinite(width) &&
        Number.isFinite(thickness) &&
        Number.isFinite(density)
    ) {
        return (blankLength * width * thickness * density) / 1e9;
    }
    return null;
};

// Ширина гибочной зоны (полная) по её полуширине
export const calculatePlasticZoneWidth = (halfWidth) =>
    halfWidth !== undefined && halfWidth !== null ? halfWidth * 2 : null;

// Доля толщины, готовая к гибке, в пределах требуемой зоны: наименьшая на отрезке [0, halfWidth]
// (formingFractionY — [[y, доля], …] по узлам ширины, между узлами — линейно)
export const formingFractionWithin = (formingFractionY, halfWidth) => {
    if (!Array.isArray(formingFractionY) || !formingFractionY.length || !Number.isFinite(halfWidth)) return null;
    let min = Infinity;
    for (let j = 0; j < formingFractionY.length; j++) {
        const [y, f] = formingFractionY[j];
        if (y <= halfWidth) { min = Math.min(min, f); continue; }
        const [y0, f0] = formingFractionY[j - 1] ?? [y, f];
        min = Math.min(min, y > y0 ? f0 + (f - f0) * (halfWidth - y0) / (y - y0) : f);
        break;
    }
    return min;
};

// Требуемая ширина нагрева для гиба: в изгиб уходит дуга нейтрального слоя
//   W = θ · (r + K·t),  θ — угол поворота полки (180° − угол между полками), r — радиус
//   инструмента машины (внутренний радиус гиба), K — коэффициент нейтрального слоя.
export const calculateRequiredZoneWidth = (bendAngleDeg, toolRadius, thickness, kFactor) => {
    const turn = 180 - Number(bendAngleDeg);
    const r = Number(toolRadius);
    const t = Number(thickness);
    const k = Number(kFactor);
    if (!Number.isFinite(turn) || !Number.isFinite(r) || !Number.isFinite(t) || !Number.isFinite(k) || turn <= 0) return null;
    return (turn * Math.PI / 180) * (r + k * t);
};

// Самый требовательный гиб профиля (наибольший поворот) или выбранный
export const findGoverningBend = (bends, selectedIndex = -1) => {
    const list = Array.isArray(bends) ? bends : [];
    if (selectedIndex >= 0 && list[selectedIndex]) return { index: selectedIndex, angle: Number(list[selectedIndex].angle) };
    let best = null;
    list.forEach((b, index) => {
        const angle = Number(b?.angle);
        if (Number.isFinite(angle) && (!best || angle < best.angle)) best = { index, angle };
    });
    return best;
};
