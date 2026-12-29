// Профиль температуры по толщине между узлами сетки — кубическая интерполяция Лагранжа по 4 ближайшим узлам.
// Самый холодный слой бывает между узлами (в конце нагрева он в толще листа, где узлов мало), поэтому минимум
// ищется по профилю: по одним узлам он выходил на величину до 0,7 K выше

// Веса интерполяции Лагранжа по узлам nodes в точке at
export function lagrangeWeights(nodes, at) {
    const n = nodes.length, w = new Float64Array(n);
    for (let a = 0; a < n; a++) {
        let L = 1;
        for (let b = 0; b < n; b++) if (b !== a) L *= (at - nodes[b]) / (nodes[a] - nodes[b]);
        w[a] = L;
    }
    return w;
}

// n ближайших к точке xq узлов сетки xs и их веса
export function lagrangeStencil(xs, xq, n) {
    let k = 0;
    while (k < xs.length - 2 && xs[k + 1] < xq) k++;
    const first = Math.max(0, Math.min(k - ((n >> 1) - 1), xs.length - n));
    const nodes = Array.from({ length: n }, (_, a) => first + a);
    return { nodes, w: lagrangeWeights(nodes.map((m) => xs[m]), xq) };
}

// Кубика на интервале [xs[i], xs[i+1]]: f = c0 + c1·u + c2·u² + c3·u³, u = x − x0 (узлы — те же, что у lagrangeStencil)
function cubicOnInterval(xs, n, i, at) {
    const s = Math.max(0, Math.min(i - 1, n - 4));
    const x0 = xs[s], d1 = xs[s + 1] - x0, d2 = xs[s + 2] - x0, d3 = xs[s + 3] - x0;
    const f0 = at(s), a1 = (at(s + 1) - f0) / d1, b1 = (at(s + 2) - f0) / d2, b2 = (at(s + 3) - f0) / d3;
    const a2 = (b1 - a1) / (d2 - d1), a3 = ((b2 - a1) / (d3 - d1) - a2) / (d3 - d2);
    return { x0, c0: f0, c1: a1 - a2 * d1 + a3 * d1 * d2, c2: a2 - a3 * (d1 + d2), c3: a3 };
}
const cubicAt = ({ x0, c0, c1, c2, c3 }, x) => { const u = x - x0; return c0 + u * (c1 + u * (c2 + u * c3)); };
// Точки, где наклон кубики равен нулю: [минимум, максимум]
function cubicExtrema({ x0, c1, c2, c3 }) {
    const disc = c2 * c2 - 3 * c1 * c3;
    if (!(disc > 0)) return [];
    const root = Math.sqrt(disc);
    // корни 3·c3·u² + 2·c2·u + c1 = 0 — в виде, устойчивом при малом c3
    const q = -(c2 + (c2 >= 0 ? root : -root));
    return (c2 >= 0 ? [c1 / q, q / (3 * c3)] : [q / (3 * c3), c1 / q]).map((u) => x0 + u);
}

// Самая холодная точка профиля: { value, x }. n — число узлов, at(i) — температура в узле i
export function coldestPoint(xs, n, at) {
    let iMin = 0;
    for (let i = 1; i < n; i++) if (at(i) < at(iMin)) iMin = i;
    let value = at(iMin), x = xs[iMin];
    if (n < 4) return { value, x };
    for (let i = Math.max(0, iMin - 1); i <= Math.min(n - 2, iMin); i++) {
        const cubic = cubicOnInterval(xs, n, i, at), [xm] = cubicExtrema(cubic);
        if (!(xm > xs[i] && xm < xs[i + 1])) continue;
        const v = cubicAt(cubic, xm);
        if (v < value) { value = v; x = xm; }
    }
    return { value, x };
}

// Доля толщины, где профиль не холоднее level
export function fractionAtLeast(xs, n, at, level) {
    const total = xs[n - 1] - xs[0];
    if (!(total > 0) || n < 4) return at(0) >= level ? 1 : 0;
    let length = 0;
    for (let i = 0; i + 1 < n; i++) {
        const cubic = cubicOnInterval(xs, n, i, at), f = (x) => cubicAt(cubic, x) - level;
        // между крайними точками интервала и экстремумами кубика монотонна: на участке не больше одного перехода
        const cuts = [xs[i], ...cubicExtrema(cubic).filter((x) => x > xs[i] && x < xs[i + 1]).sort((p, q) => p - q), xs[i + 1]];
        for (let k = 0; k + 1 < cuts.length; k++) {
            const above = f(cuts[k]) >= 0;
            if (above === (f(cuts[k + 1]) >= 0)) { if (above) length += cuts[k + 1] - cuts[k]; continue; }
            let lo = cuts[k], hi = cuts[k + 1];
            for (let it = 0; it < 50; it++) { const mid = 0.5 * (lo + hi); if ((f(mid) >= 0) === above) lo = mid; else hi = mid; }
            length += above ? lo - cuts[k] : cuts[k + 1] - lo;
        }
    }
    return Math.min(1, length / total);
}
