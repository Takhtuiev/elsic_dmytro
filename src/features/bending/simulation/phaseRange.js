import { simulate2DHeating } from "./heating2DModel";
import { getPidPhaseRangeSeconds, machineHasPid } from "../optimizer/optimizer.config";

// ============================================================================
// ДИАПАЗОН РЕЗУЛЬТАТА ПО ФАЗЕ РЕГУЛЯТОРА
// Момент, когда лист попадает в цикл регулятора, в производстве случаен; от него зависят время нагрева
// и пиковая температура поверхности. Зависимость от фазы гладкая и периодическая (период — общий цикл
// верхнего и нижнего регуляторов), поэтому экстремумы ищутся напрямую, без модели: грубый обход периода
// (SCAN_POINTS фаз) показывает, где они лежат, вокруг лучшей точки каждого — вилка ± шаг обхода, и
// золотое сечение сужает её до разрешения фазы. Расчёты — с сетками основного расчёта (кэш плана)
// ============================================================================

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

export function phaseRangeTotal(machine) {
    const period = getPidPhaseRangeSeconds({ machine });
    return SCAN_POINTS + GOALS.length * goldenSteps(2 * period / SCAN_POINTS);
}

// profile — { thickness, material, machine, simulation }; heatingTimeS — время нагрева (с) для всех фаз;
// onProgress(done, total); shouldStop() — прервать.
// Возвращает null, если у станка нет регулятора, или { period, heatingTimeS, points,
// peakSurface: {min, max} } — каждый экстремум с фазой, значением и поверхностью
export async function computePhaseRange(profile, { heatingTimeS, onProgress, shouldStop = () => false } = {}) {
    if (!machineHasPid({ machine: profile.machine })) return null;
    if (!(heatingTimeS > 0)) return null;
    const simulation = { ...profile.simulation, target: { type: "time", value: heatingTimeS } };
    const period = getPidPhaseRangeSeconds({ machine: profile.machine });
    const total = phaseRangeTotal(profile.machine);
    const cache = new Map();
    const wrap = (ph) => {
        const r = Math.round((((ph % period) + period) % period) / PHASE_RESOLUTION_S) * PHASE_RESOLUTION_S;
        return r >= period ? 0 : r;
    };
    // прогресс — по шагам обхода (повтор фазы из кэша — тоже шаг), их число известно заранее
    let steps = 0;
    const evaluate = async (rawPhase) => {
        const point = await evaluatePhase(rawPhase);
        steps++;
        onProgress?.(Math.min(steps, total), total);
        return point;
    };
    const evaluatePhase = async (rawPhase) => {
        const phase = wrap(rawPhase);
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
            coldPoint: ok ? coldPointC(res) ?? NaN : NaN
        };
        cache.set(phase, point);
        // уступить очередь сообщений (новые параметры — прервать обход)
        await new Promise((r) => setTimeout(r, 0));
        return point;
    };

    try {
        const h = period / SCAN_POINTS;
        const scan = [];
        for (let i = 0; i < SCAN_POINTS; i++) scan.push(await evaluate(i * h));
        const found = {};
        for (const { key, sign } of GOALS) {
            const valid = (p) => p.ok && Number.isFinite(p[key]);
            const better = (p, q) => (valid(p) && (!valid(q) || sign * p[key] > sign * q[key]) ? p : q);
            let best = scan.reduce((a, p) => better(p, a));
            if (!valid(best)) continue;
            let a = best.phase - h, b = best.phase + h;
            let c = b - GOLDEN * (b - a), d = a + GOLDEN * (b - a);
            let fc = await evaluate(c), fd = await evaluate(d);
            while (b - a > PHASE_RESOLUTION_S) {
                if (better(fc, fd) === fc) { b = d; d = c; fd = fc; c = b - GOLDEN * (b - a); fc = await evaluate(c); }
                else { a = c; c = d; fc = fd; d = a + GOLDEN * (b - a); fd = await evaluate(d); }
            }
            best = better(better(fc, fd), best);
            found[`${key}:${sign > 0 ? "max" : "min"}`] = best;
        }
        const pick = (key, goal) => {
            const p = found[`${key}:${goal}`];
            return p ? { phase: p.phase, value: p[key], side: key === "peakSurface" ? p.peakSide : undefined, time: key === "peakSurface" ? p.peakTime : undefined, top: p.top, bottom: p.bottom } : null;
        };
        return {
            period,
            heatingTimeS,
            runs: cache.size,
            points: [...cache.values()].sort((p, q) => p.phase - q.phase),
            peakSurface: { min: pick("peakSurface", "min"), max: pick("peakSurface", "max") },
            coldPoint: { min: pick("coldPoint", "min"), max: pick("coldPoint", "max") }
        };
    } catch (e) {
        if (e?.message === "stopped") return undefined;
        throw e;
    }
}
