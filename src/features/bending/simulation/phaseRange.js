import { simulate2DHeating } from "./heating2DModel";
import { getPidPhaseRangeSeconds, machineHasPid } from "../optimizer/optimizer.config";

// ============================================================================
// ДИАПАЗОН РЕЗУЛЬТАТА ПО ФАЗЕ РЕГУЛЯТОРА
// Момент, когда лист попадает в цикл регулятора, в производстве случаен. При заданном времени нагрева
// от фазы зависят пиковая температура горячей поверхности и температура холодной точки по толщине.
// 1. Фазы экстремумов ищутся по расчётам по толщине (1D) — в десятки раз дешевле 2D, а фазы
//    экстремумов в середине листа почти те же (2D сдвигает их на 0–1 с). Зависимость от фазы гладкая и
//    периодическая (лист сглаживает колебания ТЭНов): она восстанавливается тригонометрическим полиномом
//    по равномерным фазам общего цикла регуляторов, и экстремумы находятся по нему. Горячая поверхность —
//    большая из верхней и нижней, у неё излом, где горячей становится другая сторона: каждая поверхность
//    восстанавливается отдельно (гладкие), потом берётся большая.
// 2. В 2D — по одному расчёту в найденных фазах; по ним проверяется, повторяет ли 2D форму 1D-кривой.
//    Повторяет — фазы верны; нет — проверяются соседние фазы и шаги в сторону лучшей. Излом горячей
//    поверхности в 2D сдвинут (края листа по-разному влияют на верх и низ) — уточняется методом секущих.
// Если узлов восстановления слишком много (несоизмеримые периоды), — обход и золотое сечение в 2D.
// Расчёты — с сетками основного расчёта (кэш плана)
// ============================================================================

// Узлов восстановления на самый короткий период регулятора: проверено по 48 фазам на станке линии 1
// (2–8 мм) — экстремумы по 16 фазам совпадают с прямым поиском; 12 фаз дают промах до 0,3 K на изломе
const POINTS_PER_PERIOD = 16;
// Не больше стольких 1D-расчётов на восстановление (≈ 7 мс каждый): общий цикл регуляторов с разными
// периодами длиннее — обход с золотым сечением в 2D
const MAX_1D_POINTS = 400;
// Цена 1D-расчёта в долях 2D (для прогресса): по замерам на 2–8 мм — около двадцатой
const COST_1D = 0.05;
// Проверка гладкого экстремума в 2D: соседние фазы на таком расстоянии (с) от найденной по 1D
const GUARD_S = 2;
// Итераций метода секущих для излома горячей поверхности (обычно хватает 2–3)
const SECANT_ITERATIONS = 5;
// Выигрыш меньше этого (К) — уже не экстремум ищется, а шум расчёта: на порядок меньше его погрешности
const VALUE_TOLERANCE_K = 0.01;
const SCAN_POINTS = 8;
// Разрешение фазы: около экстремума величина меняется с фазой как парабола — ошибка фазы на полсекунды
// стоит тысячные доли кельвина, на два порядка меньше погрешности расчёта
const PHASE_RESOLUTION_S = 1;
const GOLDEN = (Math.sqrt(5) - 1) / 2;
// число вычислений золотого сечения: две начальные точки и по одной на каждое сужение вилки в 1/GOLDEN раз
const goldenSteps = (bracket) => (bracket > PHASE_RESOLUTION_S ? 2 + Math.ceil(Math.log(bracket / PHASE_RESOLUTION_S) / Math.log(1 / GOLDEN)) : 2);

// Экстремумы при заданном времени нагрева (из основного расчёта при средней температуре ТЭНов — как
// на станке, где задаётся время): пиковая температура горячей поверхности за нагрев (min, max)
// и температура холодной точки по толщине в конце нагрева (min, max)
const GOALS = [
    { key: "peakSurface", sign: 1 }, { key: "peakSurface", sign: -1 },
    { key: "coldPoint", sign: 1 }, { key: "coldPoint", sign: -1 }
];

// Тригонометрический полином через N равноотстоящих точек периода P (интерполяция)
function trigInterpolant(values, period) {
    const N = values.length, H = Math.floor(N / 2), a = [], b = [];
    for (let k = 0; k <= H; k++) {
        let c = 0, sn = 0;
        for (let j = 0; j < N; j++) {
            const w = (2 * Math.PI * k * j) / N;
            c += values[j] * Math.cos(w);
            sn += values[j] * Math.sin(w);
        }
        a.push((2 * c) / N);
        b.push((2 * sn) / N);
    }
    return (x) => {
        let v = a[0] / 2;
        for (let k = 1; k <= H; k++) {
            const w = (2 * Math.PI * k * x) / period;
            const f = N % 2 === 0 && k === H ? 0.5 : 1;
            v += f * (a[k] * Math.cos(w) + b[k] * Math.sin(w));
        }
        return v;
    };
}

// Холодная точка по толщине в середине листа (y = 0) в конце нагрева, °C: минимум по узлам, уточнённый
// вершиной параболы через узел минимума и его соседей (как при определении цели расчёта)
export function coldPointC(result) {
    const P = result?.temperatureProfile, H = P?.heating;
    if (!H?.T || !H.xCoordinatesMm || !(H.Nx > 0)) return null;
    const Ny = P.Ny, x = H.xCoordinatesMm, T = (i) => H.T[i * Ny];
    let k = 0;
    for (let i = 1; i < H.Nx; i++) if (T(i) < T(k)) k = i;
    if (k === 0 || k === H.Nx - 1) return T(k);
    const x0 = x[k - 1], x1 = x[k], x2 = x[k + 1], y0 = T(k - 1), y1 = T(k), y2 = T(k + 1);
    const d = (x0 - x1) * (x0 - x2) * (x1 - x2);
    const a = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d;
    const b = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    if (!(a > 0)) return y1;
    const xv = -b / (2 * a);
    if (xv < x0 || xv > x2) return y1;
    const c = y1 - a * x1 * x1 - b * x1;
    return Math.min(y1, a * xv * xv + b * xv + c);
}

// Станок с ТЭНами на средней температуре регулятора (без колебаний): результат практически совпадает
// со средним по всем фазам (нелинейность излучения при амплитуде в десятки градусов почти не сдвигает
// среднее), но не зависит от фазы, которую на производстве не задать
export function meanHeaterMachine(machine) {
    if (!machine?.heaters) return machine;
    return {
        ...machine,
        heaters: machine.heaters.map((h) => (h?.pid ? { ...h, pid: { ...h.pid, amplitudeC: 0 } } : h))
    };
}

// Регуляторы станка: число периодов в общем цикле и число равномерных фаз восстановления (0 — обход)
// (узлы — по POINTS_PER_PERIOD на самый короткий период: столько гармоник у колебаний каждого ТЭНа)
function fourierPlan(machine, period) {
    const periods = (machine?.heaters || []).map((h) => h?.pid?.periodSeconds).filter((p) => p > 0);
    const n = periods.length ? POINTS_PER_PERIOD * Math.max(1, Math.ceil(period / Math.min(...periods) - 1e-9)) : POINTS_PER_PERIOD;
    return n <= MAX_1D_POINTS ? n : 0;
}

export function phaseRangeTotal(machine) {
    const period = getPidPhaseRangeSeconds({ machine });
    const n = fourierPlan(machine, period);
    // 2D-расчёты: по одному на экстремум и около двух на уточнение излома
    return n > 0 ? n * COST_1D + GOALS.length + 2 : SCAN_POINTS + GOALS.length * goldenSteps(2 * period / SCAN_POINTS);
}

// profile — { thickness, material, machine, simulation }; heatingTimeS — время нагрева (с) для всех фаз;
// onProgress(done, total); shouldStop() — прервать.
// Возвращает null, если у станка нет регулятора, или { period, heatingTimeS, runs, points,
// peakSurface: {min, max}, coldPoint: {min, max} } — каждый экстремум с фазой, значением и поверхностью
export async function computePhaseRange(profile, { heatingTimeS, onProgress, shouldStop = () => false } = {}) {
    if (!machineHasPid({ machine: profile.machine })) return null;
    if (!(heatingTimeS > 0)) return null;
    const simulation = { ...profile.simulation, target: { type: "time", value: heatingTimeS } };
    const period = getPidPhaseRangeSeconds({ machine: profile.machine });
    const fourierN = fourierPlan(profile.machine, period);
    let total = phaseRangeTotal(profile.machine);
    const cache = new Map();
    const wrap = (ph) => {
        const r = Math.round((((ph % period) + period) % period) / PHASE_RESOLUTION_S) * PHASE_RESOLUTION_S;
        return r >= period ? 0 : r;
    };
    // прогресс — по работе: 2D-шаг (повтор фазы из кэша — тоже шаг) — единица, 1D-расчёт — его доля;
    // уточнение добавляет шаги к оценке
    let steps = 0;
    const report = () => onProgress?.(Math.min(steps, total), total);
    const evaluate = async (rawPhase, exact = false) => {
        const point = await evaluatePhase(rawPhase, exact);
        steps++;
        total = Math.max(total, steps);
        report();
        return point;
    };
    // Расчёт по толщине (1D) — в десятки раз дешевле 2D: по нему ищутся фазы экстремумов
    const simulation1D = { ...simulation, oneDimensional: true };
    let runs1D = 0;
    const evaluate1D = async (phase) => {
        if (shouldStop()) throw new Error("stopped");
        runs1D++;
        const res = simulate2DHeating({
            thicknessMm: profile.thickness,
            material: profile.material,
            machine: { ...profile.machine, pidPhaseOffsetSeconds: phase },
            simulation: simulation1D
        });
        const ok = res?.status?.type !== "error" && res?.reachedTarget !== false && res?.heatingPeakTemperature;
        steps += COST_1D;
        report();
        await new Promise((r) => setTimeout(r, 0));
        return ok
            ? { top: res.heatingPeakTemperature.topC, bottom: res.heatingPeakTemperature.bottomC, cold: coldPointC(res) }
            : null;
    };
    // exact — фаза без округления до разрешения (равномерные узлы восстановления)
    const evaluatePhase = async (rawPhase, exact) => {
        const phase = exact ? (((rawPhase % period) + period) % period) : wrap(rawPhase);
        if (cache.has(phase)) return cache.get(phase);
        if (shouldStop()) throw new Error("stopped");
        const res = simulate2DHeating({
            thicknessMm: profile.thickness,
            material: profile.material,
            machine: { ...profile.machine, pidPhaseOffsetSeconds: phase },
            simulation
        });
        const P = res?.temperatureProfile, H = P?.heating;
        const ok = Boolean(H) && res.status?.type !== "error" && res.reachedTarget !== false;
        const top = ok ? H.T[0] : NaN, bottom = ok ? H.T[(H.Nx - 1) * P.Ny] : NaN;
        const point = {
            phase, ok,
            heatingTime: ok ? res.heatingTimeSeconds : NaN,
            top, bottom,
            // пик — максимум за весь нагрев, а не в его конце: при колебаниях ТЭНов поверхность может
            // пройти через запретную зону и к концу нагрева остыть ниже
            peakSurface: ok && res.heatingPeakTemperature ? res.heatingPeakTemperature.valueC : NaN,
            peakSide: res?.heatingPeakTemperature?.side,
            peakTime: res?.heatingPeakTemperature?.timeSeconds,
            peakTop: ok ? res.heatingPeakTemperature?.topC ?? NaN : NaN,
            peakBottom: ok ? res.heatingPeakTemperature?.bottomC ?? NaN : NaN,
            errorBoundC: res?.technicalMetrics?.accuracy?.errorBoundC,
            coldPoint: ok ? coldPointC(res) ?? NaN : NaN
        };
        cache.set(phase, point);
        // уступить очередь сообщений (новые параметры — прервать обход)
        await new Promise((r) => setTimeout(r, 0));
        return point;
    };

    const valid = (key) => (p) => p.ok && Number.isFinite(p[key]);
    const betterOf = (key, sign) => (p, q) => (valid(key)(p) && (!valid(key)(q) || sign * p[key] > sign * q[key]) ? p : q);
    // золотое сечение экстремума в вилке [a, b] от лучшей известной точки
    const golden = async (key, sign, a, b, best) => {
        const better = betterOf(key, sign);
        let c = b - GOLDEN * (b - a), d = a + GOLDEN * (b - a);
        let fc = await evaluate(c), fd = await evaluate(d);
        while (b - a > PHASE_RESOLUTION_S) {
            if (better(fc, fd) === fc) { b = d; d = c; fd = fc; c = b - GOLDEN * (b - a); fc = await evaluate(c); }
            else { a = c; c = d; fc = fd; d = a + GOLDEN * (b - a); fd = await evaluate(d); }
        }
        return better(better(fc, fd), best);
    };

    try {
        const found = {};
        if (fourierN > 0) {
            // 1. Фазы экстремумов — по расчётам по толщине (1D): зависимость от фазы восстанавливается
            // тригонометрическим полиномом по равномерным фазам, верх и низ — отдельно
            const h = period / fourierN;
            const scan1D = [];
            for (let i = 0; i < fourierN; i++) scan1D.push(await evaluate1D(i * h));
            if (scan1D.every((p) => p && Number.isFinite(p.top) && Number.isFinite(p.cold))) {
                const hasBottom = scan1D.every((p) => Number.isFinite(p.bottom));
                const fTop = trigInterpolant(scan1D.map((p) => p.top), period);
                const fBottom = hasBottom ? trigInterpolant(scan1D.map((p) => p.bottom), period) : null;
                const fCold = trigInterpolant(scan1D.map((p) => p.cold), period);
                const peak = (x) => (fBottom ? Math.max(fTop(x), fBottom(x)) : fTop(x));
                const curve = { peakSurface: peak, coldPoint: fCold };
                const argExt = (f, sign) => {
                    let bestX = 0, bestV = -Infinity;
                    for (let x = 0; x < period; x += PHASE_RESOLUTION_S) {
                        const v = sign * f(x);
                        if (v > bestV) { bestV = v; bestX = x; }
                    }
                    return bestX;
                };
                // 2. В 2D: по одному расчёту в найденных фазах. Каждый даёт все величины сразу (пик верха,
                // пик низа, холодная точка) — по этим точкам проверяется, повторяет ли 2D форму 1D-кривой
                // (2D ≈ a + b·1D, отклонение не больше погрешности расчёта). Повторяет — фаза из 1D верна, и
                // расчёт в ней и есть экстремум; нет — проверяются соседние фазы ±GUARD_S и шаги в сторону
                // лучшей. Минимум горячей поверхности на изломе (горячей становится другая сторона): пик
                // другой стороны 1D повторяет хуже, и излом в 2D сдвинут — он ищется методом секущих
                const goals = GOALS.map(({ key, sign }) => {
                    const x = argExt(curve[key], sign);
                    const kink = key === "peakSurface" && sign < 0 && fBottom
                        && Math.sign(fTop(x - PHASE_RESOLUTION_S) - fBottom(x - PHASE_RESOLUTION_S)) !== Math.sign(fTop(x + PHASE_RESOLUTION_S) - fBottom(x + PHASE_RESOLUTION_S));
                    // величина, по которой проверяется форма: холодная точка или пик горячей стороны в этой фазе
                    const quantity = key === "coldPoint" ? "coldPoint" : (!fBottom || fTop(x) >= fBottom(x) ? "peakTop" : "peakBottom");
                    return { key, sign, x, kink, quantity };
                });
                const first = [];
                for (const g of goals) first.push(await evaluate(g.x));
                const curves1D = { coldPoint: fCold, peakTop: fTop, peakBottom: fBottom };
                const shapeOk = (quantity) => {
                    const f1 = curves1D[quantity];
                    const pts = [...new Map(first.filter((p) => p.ok && Number.isFinite(p[quantity])).map((p) => [p.phase, p])).values()];
                    if (!f1 || pts.length < 3) return false;
                    const xs = pts.map((p) => f1(p.phase)), ys = pts.map((p) => p[quantity]);
                    const n = xs.length, mx = xs.reduce((u, v) => u + v) / n, my = ys.reduce((u, v) => u + v) / n;
                    let sxy = 0, sxx = 0;
                    for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
                    if (!(sxx > 0)) return false;
                    const bb = sxy / sxx, aa = my - bb * mx;
                    const tol = Math.max(...pts.map((p) => p.errorBoundC || 0), VALUE_TOLERANCE_K);
                    return bb > 0 && ys.every((y, i) => Math.abs(y - aa - bb * xs[i]) <= tol);
                };
                for (const { key, sign, x, kink, quantity } of goals) {
                    const better = betterOf(key, sign);
                    let best;
                    if (kink) {
                        const g1D = (u) => fTop(u) - fBottom(u);
                        const slope = (g1D(x + PHASE_RESOLUTION_S) - g1D(x - PHASE_RESOLUTION_S)) / (2 * PHASE_RESOLUTION_S);
                        let x0 = x, p0 = await evaluate(x0);
                        best = p0;
                        let g0 = p0.peakTop - p0.peakBottom, s0 = slope;
                        const tried = [p0];
                        for (let it = 0; it < SECANT_ITERATIONS && Number.isFinite(g0) && s0 !== 0; it++) {
                            const x1 = x0 - g0 / s0;
                            if (Math.abs(x1 - x0) < PHASE_RESOLUTION_S || Math.abs(x1 - x) > h) break;
                            const p1 = await evaluate(x1);
                            tried.push(p1);
                            best = better(p1, best);
                            const g1 = p1.peakTop - p1.peakBottom;
                            s0 = (g1 - g0) / (p1.phase - p0.phase || PHASE_RESOLUTION_S);
                            x0 = p1.phase; p0 = p1; g0 = g1;
                        }
                        // излом зажат между соседними фазами (разность верха и низа меняет знак) — найден с точностью
                        // до разрешения; иначе — соседние фазы лучшей
                        const gOf = (p) => p.peakTop - p.peakBottom;
                        const bracketed = tried.some((p) => tried.some((q) => Math.abs(p.phase - q.phase) <= PHASE_RESOLUTION_S && gOf(p) * gOf(q) <= 0 && p !== q));
                        if (!bracketed) {
                            best = [await evaluate(best.phase - PHASE_RESOLUTION_S), await evaluate(best.phase + PHASE_RESOLUTION_S)].reduce((q, p) => better(p, q), best);
                        }
                    } else {
                        const c = await evaluate(x);
                        best = first.reduce((q, p) => better(p, q), c);
                        if (!shapeOk(quantity)) {
                            const l = await evaluate(x - GUARD_S), r = await evaluate(x + GUARD_S);
                            best = better(better(l, r), best);
                            // сосед заметно лучше — экстремум в 2D дальше: шаги в его сторону, пока есть выигрыш
                            const gain = (p, q) => sign * (p[key] - q[key]);
                            if (best !== c && gain(best, c) > VALUE_TOLERANCE_K) {
                                const dir = best === l ? -1 : 1;
                                for (let k = 2; k * GUARD_S <= h; k++) {
                                    const next = await evaluate(x + dir * k * GUARD_S);
                                    if (!(gain(next, best) > VALUE_TOLERANCE_K)) { best = better(next, best); break; }
                                    best = next;
                                }
                            }
                        }
                    }
                    found[`${key}:${sign > 0 ? "max" : "min"}`] = best;
                }
            }
        }
        if (!Object.keys(found).length) {
            const h = period / SCAN_POINTS;
            const scan = [];
            for (let i = 0; i < SCAN_POINTS; i++) scan.push(await evaluate(i * h));
            for (const { key, sign } of GOALS) {
                const best = scan.reduce((a, p) => betterOf(key, sign)(p, a));
                if (!valid(key)(best)) continue;
                found[`${key}:${sign > 0 ? "max" : "min"}`] = await golden(key, sign, best.phase - h, best.phase + h, best);
            }
        }
        const pick = (key, goal) => {
            const p = found[`${key}:${goal}`];
            return p ? { phase: p.phase, value: p[key], side: key === "peakSurface" ? p.peakSide : undefined, time: key === "peakSurface" ? p.peakTime : undefined, top: p.top, bottom: p.bottom } : null;
        };
        return {
            period,
            heatingTimeS,
            // полных 2D-расчётов и расчётов по толщине (1D, в десятки раз дешевле — для поиска фаз)
            runs: cache.size,
            runs1D,
            points: [...cache.values()].sort((p, q) => p.phase - q.phase),
            peakSurface: { min: pick("peakSurface", "min"), max: pick("peakSurface", "max") },
            coldPoint: { min: pick("coldPoint", "min"), max: pick("coldPoint", "max") }
        };
    } catch (e) {
        if (e?.message === "stopped") return undefined;
        throw e;
    }
}
