import { simulate2DHeating } from "./heating2DModel";
import { getPidPhaseRangeSeconds, machineHasPid } from "../optimizer/optimizer.config";

// ============================================================================
// ДИАПАЗОН РЕЗУЛЬТАТА ПО ФАЗЕ РЕГУЛЯТОРА
// Момент, когда лист попадает в цикл регулятора, в производстве случаен. При заданном времени нагрева
// от фазы зависят пиковая температура горячей поверхности и температура холодной точки по толщине.
// Зависимость гладкая и периодическая (период — общий цикл регуляторов; лист сглаживает колебания
// ТЭНов), поэтому она восстанавливается тригонометрическим полиномом по равномерным фазам, и все
// экстремумы находятся по нему сразу; каждый проверяется расчётом в найденной фазе. Горячая
// поверхность — большая из верхней и нижней: у неё излом, где лидерство переходит к другой
// поверхности, поэтому восстанавливается каждая поверхность отдельно (гладкие), а потом берётся
// большая. Если проверка расходится с восстановленным значением больше погрешности расчёта, экстремум
// уточняется золотым сечением вокруг найденной фазы. Если периоды верхнего и нижнего регуляторов
// несоизмеримы (общий цикл — много периодов), — равномерный обход и золотое сечение для каждого
// экстремума. Расчёты — с сетками основного расчёта (кэш плана)
// ============================================================================

// Фаз на период регулятора: проверено по 48 фазам на станке линии 1 (2–8 мм) — экстремумы по 16 фазам
// совпадают с прямым поиском в пределах погрешности расчёта; 12 фаз уже дают промах до 0,3 K на изломе
const POINTS_PER_PERIOD = 16;
// Общий цикл не длиннее стольких периодов — восстановление по фазе; иначе — обход с золотым сечением
const MAX_FOURIER_PERIODS = 3;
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
function fourierPlan(machine, period) {
    const periods = (machine?.heaters || []).map((h) => h?.pid?.periodSeconds).filter((p) => p > 0);
    const cycles = periods.length ? Math.round(period / Math.max(...periods)) : 1;
    return cycles <= MAX_FOURIER_PERIODS ? POINTS_PER_PERIOD * Math.max(1, cycles) : 0;
}

export function phaseRangeTotal(machine) {
    const period = getPidPhaseRangeSeconds({ machine });
    const n = fourierPlan(machine, period);
    return n > 0 ? n + GOALS.length : SCAN_POINTS + GOALS.length * goldenSteps(2 * period / SCAN_POINTS);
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
    // прогресс — по шагам (повтор фазы из кэша — тоже шаг); уточнение добавляет шаги к оценке
    let steps = 0;
    const evaluate = async (rawPhase, exact = false) => {
        const point = await evaluatePhase(rawPhase, exact);
        steps++;
        total = Math.max(total, steps);
        onProgress?.(steps, total);
        return point;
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
            const h = period / fourierN;
            const scan = [];
            for (let i = 0; i < fourierN; i++) scan.push(await evaluate(i * h, true));
            if (scan.every((p) => p.ok)) {
                const fTop = trigInterpolant(scan.map((p) => p.peakTop), period);
                const fBottom = Number.isFinite(scan[0].peakBottom) ? trigInterpolant(scan.map((p) => p.peakBottom), period) : null;
                const fCold = trigInterpolant(scan.map((p) => p.coldPoint), period);
                const curve = { peakSurface: (x) => (fBottom ? Math.max(fTop(x), fBottom(x)) : fTop(x)), coldPoint: fCold };
                // экстремумы восстановленной зависимости — по сетке с шагом разрешения фазы
                const predicted = {};
                for (const { key, sign } of GOALS) {
                    let bestX = 0, bestV = -Infinity;
                    for (let x = 0; x < period; x += PHASE_RESOLUTION_S) {
                        const v = sign * curve[key](x);
                        if (v > bestV) { bestV = v; bestX = x; }
                    }
                    predicted[`${key}:${sign}`] = { x: bestX, v: sign * bestV };
                }
                for (const { key, sign } of GOALS) {
                    const { x, v } = predicted[`${key}:${sign}`];
                    const check = await evaluate(x);
                    // лучшая из всех посчитанных фаз: экстремум не хуже ни одной из них
                    let best = [...cache.values()].reduce((q, p) => betterOf(key, sign)(p, q), check);
                    // восстановление разошлось с расчётом больше его погрешности — уточнение вокруг фазы
                    const tol = 2 * Math.max(check.errorBoundC || 0, 0.01);
                    if (!valid(key)(check) || Math.abs(check[key] - v) > tol) {
                        best = await golden(key, sign, x - h, x + h, best);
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
