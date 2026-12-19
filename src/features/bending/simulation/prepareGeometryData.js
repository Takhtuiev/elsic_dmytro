/* eslint-disable no-restricted-globals */
import {
    buildIsobands,
    buildIsolines,
    buildSectionField,
    findFullThicknessHalfWidth,
    thicknessFractionAtLeast
} from "./IsothermsModel";
import { temperatureLevels, temperatureZoneBands } from "../charts/temperatureZones";
import { midThicknessAt } from "./heating2DModel";

// Профиль по толщине — гладкой кривой между узлами: кубический Эрмит, наклон в узле — по параболе через
// него и двух соседей (как реконструкция в модели, второй порядок). Монотонная интерполяция графика
// ставит нулевой наклон в узле с наименьшим значением, и минимум между узлами (у поверхности в конце
// нагрева) рисуется ступенькой
const SMOOTH_POINTS_PER_INTERVAL = 16;
function smoothProfile(xs, vs) {
    const n = xs.length;
    if (n < 3 || !vs.every(Number.isFinite)) return xs.map((x, i) => [x, vs[i]]);
    const slopeAt = (i) => {
        const j = Math.min(n - 2, Math.max(1, i));      // центр параболы (у краёв — соседний узел)
        const x0 = xs[j - 1], x1 = xs[j], x2 = xs[j + 1], v0 = vs[j - 1], v1 = vs[j], v2 = vs[j + 1];
        const x = xs[i];
        // производная параболы Лагранжа через три узла в точке x
        return v0 * (2 * x - x1 - x2) / ((x0 - x1) * (x0 - x2))
            + v1 * (2 * x - x0 - x2) / ((x1 - x0) * (x1 - x2))
            + v2 * (2 * x - x0 - x1) / ((x2 - x0) * (x2 - x1));
    };
    const d = xs.map((_, i) => slopeAt(i));
    const out = [[xs[0], vs[0]]];
    for (let i = 0; i < n - 1; i++) {
        const h = xs[i + 1] - xs[i];
        for (let k = 1; k <= SMOOTH_POINTS_PER_INTERVAL; k++) {
            const t = k / SMOOTH_POINTS_PER_INTERVAL, t2 = t * t, t3 = t2 * t;
            const v = (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * d[i] + (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * h * d[i + 1];
            out.push([xs[i] + t * h, v]);
        }
    }
    return out;
}

/**
 * Генерирует массивы точек для графиков React-компонента на основе физики материала
 * и рассчитанного двумерного температурного профиля.
 */
export function prepareGeometryData(material, result2D, ui = {}) {
    const profileData = result2D?.temperatureProfile;
    if (!profileData) return null;

    const showVerticalSlice = ui.showVerticalSlice ?? true;
    const showHorizontalWidth = Boolean(ui.showHorizontalWidth);
    const showContours2D = Boolean(ui.showContours2D);
    const showTimeDynamics = Boolean(ui.showTimeDynamics);
    const showHeaterDynamics = ui.showHeaterDynamics ?? true;

    // У нагрева и паузы свои сетки по толщине (сетка перестраивается в конце нагрева)
    const { yCoordinatesMm, Ny, heating: heatingPhase, pause: pausePhase } = profileData;
    const { xCoordinatesMm, Nx, T: pause } = pausePhase;
    const { xCoordinatesMm: xCoordinatesMmH, Nx: NxH, T: heating } = heatingPhase;
    const thickness = xCoordinatesMm[Nx - 1];
    const width = (yCoordinatesMm[Ny - 1] * 2);
    const matKFactor = material?.kFactor ?? 0;

    // Расчет дельта Т для вертикального среза прямо на месте
    let heatingMaxT = -Infinity, heatingMinT = Infinity;
    let pauseMaxT = -Infinity, pauseMinT = Infinity;
    let hasValidH = false, hasValidP = false;

    const vertPointsHeating = [];
    const vertPointsPause = [];
    // узлы расчёта (точки на графике) — линия между ними гладкая
    const vertNodesHeating = [];
    const vertNodesPause = [];
    const targetYIdx = 0; // Индекс геометрического центра детали по ширине

    // Данные для фазы нагрева
    const columnH = Array.from({ length: NxH }, (_, i) => heating[i * Ny + targetYIdx]);
    if (showVerticalSlice) columnH.forEach((v, i) => vertNodesHeating.push([xCoordinatesMmH[i], v]));
    for (const [x, valH] of smoothProfile(Array.from(xCoordinatesMmH), columnH)) {
        if (showVerticalSlice) vertPointsHeating.push([x, valH]);
        if (Number.isFinite(valH)) {
            if (valH > heatingMaxT) heatingMaxT = valH;
            if (valH < heatingMinT) heatingMinT = valH;
            hasValidH = true;
        }
    }

    // Данные для фазы паузы (охлаждения)
    const columnP = Array.from({ length: Nx }, (_, i) => pause[i * Ny + targetYIdx]);
    if (showVerticalSlice) columnP.forEach((v, i) => vertNodesPause.push([xCoordinatesMm[i], v]));
    for (const [x, valP] of smoothProfile(Array.from(xCoordinatesMm), columnP)) {
        if (showVerticalSlice) vertPointsPause.push([x, valP]);
        if (Number.isFinite(valP)) {
            if (valP > pauseMaxT) pauseMaxT = valP;
            if (valP < pauseMinT) pauseMinT = valP;
            hasValidP = true;
        }
    }

    const heatingDeltaT = hasValidH ? (heatingMaxT - heatingMinT) : null;
    const pauseDeltaT = hasValidP ? (pauseMaxT - pauseMinT) : null;

    // --- CHART 3 (Horizontal Width) ---
    const rawHorTopH = [], rawHorMidH = [], rawHorBotH = [];
    const rawHorTopP = [], rawHorMidP = [], rawHorBotP = [];

    if (showHorizontalWidth && Ny > 1) {
        // Середина толщины (x = h/2) — интерполяцией по узлам каждой сетки (у нагрева и паузы сетки свои,
        // узел «посередине по номеру» стоит не посередине)
        const midAtH = midThicknessAt(heating, xCoordinatesMmH, NxH, Ny);
        const midAtP = midThicknessAt(pause, xCoordinatesMm, Nx, Ny);
        const botXIdx = Nx - 1, botXIdxH = NxH - 1;

        for (let j = Ny - 1; j > 0; j--) {
            const yCoord = yCoordinatesMm[j];
            if (yCoord > 0) {
                const negY = -yCoord;
                rawHorTopH.push([negY, heating[j]]);
                rawHorMidH.push([negY, midAtH(j)]);
                rawHorBotH.push([negY, heating[botXIdxH * Ny + j]]);
                rawHorTopP.push([negY, pause[j]]);
                rawHorMidP.push([negY, midAtP(j)]);
                rawHorBotP.push([negY, pause[botXIdx * Ny + j]]);
            }
        }
        for (let j = 0; j < Ny; j++) {
            const yCoord = yCoordinatesMm[j];
            rawHorTopH.push([yCoord, heating[j]]);
            rawHorMidH.push([yCoord, midAtH(j)]);
            rawHorBotH.push([yCoord, heating[botXIdxH * Ny + j]]);
            rawHorTopP.push([yCoord, pause[j]]);
            rawHorMidP.push([yCoord, midAtP(j)]);
            rawHorBotP.push([yCoord, pause[botXIdx * Ny + j]]);
        }
    }

    // --- Гибочная зона (в момент гибки, после паузы) ---
    // Гнуть можно только там, где ВСЯ толщина не холоднее нижней температуры формования
    // (minFormingTemp): между Tg и ней материал ещё жёсткий, гибка оставляет напряжения.
    // По ширине берётся самый холодный слой каждого сечения.
    const glassTransition = Number(material?.glassTransitionTemp);
    const formingMin = Number(material?.minFormingTemp);
    const bendZoneLevel = Number.isFinite(formingMin) ? formingMin : glassTransition;
    const bendZoneHalfWidth = Number.isFinite(bendZoneLevel)
        ? findFullThicknessHalfWidth(pause, Nx, Ny, yCoordinatesMm, bendZoneLevel)
        : null;
    // Доля толщины не холоднее этого уровня по ширине: [[y, доля], …] — сколько толщины готово к гибке
    // на краю требуемой зоны, если вся толщина не прогрелась
    const formingFractionY = Number.isFinite(bendZoneLevel)
        ? Array.from({ length: Ny }, (_, j) => [yCoordinatesMm[j], thicknessFractionAtLeast(pause, Nx, Ny, xCoordinatesMm, j, bendZoneLevel)])
        : null;

    // --- CHART 4 (Contours & Polygons) ---
    let contourGraphsRaw = [];
    let fillPolygonsRaw = [];
    let fillPolygonsByPhase = { Heating: [], Pause: [] };
    // Поля сечения (для чтения температуры под курсором на графике зон)
    let sectionFields = null;

    if (showContours2D && Ny > 1 && Nx > 1 && NxH > 1) {
        // Границы и зоны — единая схема (Chart/temperatureZones.js)
        const levels = temperatureLevels(material).map(l => ({ name: l.key, value: l.value }));

        const fields = {
            Heating: buildSectionField(heating, NxH, Ny, xCoordinatesMmH, yCoordinatesMm),
            Pause: buildSectionField(pause, Nx, Ny, xCoordinatesMm, yCoordinatesMm)
        };

        // Изотермы обеих фаз: ломаные через null
        for (const phase of ["Heating", "Pause"]) {
            for (const level of levels) {
                const lines = buildIsolines(fields[phase], level.value);
                if (!lines.length) continue;
                const points = [];
                lines.forEach((line, k) => {
                    if (k) points.push(null);
                    for (const p of line) points.push(p);
                });
                contourGraphsRaw.push({ name: level.name, phase, points });
            }
        }

        // Зоны (полосы между изотермами, кольца через null) — для конца нагрева и после паузы
        const bands = temperatureZoneBands(material);
        const buildZones = (field) => {
            const zoneRings = buildIsobands(field, bands);
            return bands
                .map(b => {
                    const rings = zoneRings.get(b.key) || [];
                    if (!rings.length) return null;
                    const points = [];
                    rings.forEach((ring, k) => {
                        if (k) points.push(null);
                        for (const p of ring) points.push(p);
                    });
                    return { name: b.key, lo: b.lo, hi: b.hi, points };
                })
                .filter(Boolean);
        };
        fillPolygonsByPhase = { Heating: buildZones(fields.Heating), Pause: buildZones(fields.Pause) };
        fillPolygonsRaw = fillPolygonsByPhase.Pause;
        sectionFields = fields;
    }

    // --- CHART 2 (Time Dynamics) ---
    const graphsChart2Raw = [];
    if (showTimeDynamics && result2D.history) {
        const hist2D = result2D.history;
        const times = hist2D.time || [];
        const heatTimeSec = Number(result2D.heatingTimeSeconds || 0);

        const heatFront = [], heatCenter = [], heatBack = [];
        const coolFront = [], coolCenter = [], coolBack = [];
        let lastHeatPoint = null;

        for (let i = 0; i < times.length; i++) {
            const t = times[i];
            const fC = Number(hist2D.frontSurfaceC[i]);
            const cC = Number(hist2D.centerC[i]);
            const bC = Number(hist2D.backSurfaceC[i]);

            if (t <= heatTimeSec) {
                heatFront.push([t, fC]);
                heatCenter.push([t, cC]);
                heatBack.push([t, bC]);
                lastHeatPoint = [t, fC, cC, bC];
            } else {
                if (coolFront.length === 0 && lastHeatPoint !== null) {
                    coolFront.push([lastHeatPoint[0], lastHeatPoint[1]]);
                    coolCenter.push([lastHeatPoint[0], lastHeatPoint[2]]);
                    coolBack.push([lastHeatPoint[0], lastHeatPoint[3]]);
                }
                coolFront.push([t, fC]);
                coolCenter.push([t, cC]);
                coolBack.push([t, bC]);
            }
        }

        graphsChart2Raw.push(
            { name: "Front Surface (2D) - Heating", points: heatFront, typeKey: "frontHeat" },
            { name: "Center (2D) - Heating", points: heatCenter, typeKey: "centerHeat" },
            { name: "Back Surface (2D) - Heating", points: heatBack, typeKey: "backHeat" },
            { name: "Front Surface (2D) - Cooling", points: coolFront, typeKey: "frontCool" },
            { name: "Center (2D) - Cooling", points: coolCenter, typeKey: "centerCool" },
            { name: "Back Surface (2D) - Cooling", points: coolBack, typeKey: "backCool" }
        );
    }

    // --- CHART 5 (Heater Dynamics) ---
    const graphsHeaterRaw = [];
    if (showHeaterDynamics && result2D.history?.topHeaterC && result2D.history?.bottomHeaterC) {
        const hist2D = result2D.history;
        const times = hist2D.time || [];
        const heatTimeSec = Number(result2D.heatingTimeSeconds || 0);

        const topHeaterPoints = [];
        const bottomHeaterPoints = [];

        for (let i = 0; i < times.length; i++) {
            const t = times[i];
            if (t <= heatTimeSec) {
                const topC = hist2D.topHeaterC[i];
                const botC = hist2D.bottomHeaterC[i];

                if (topC !== null && Number.isFinite(Number(topC))) {
                    topHeaterPoints.push([t, Number(topC)]);
                }
                if (botC !== null && Number.isFinite(Number(botC))) {
                    bottomHeaterPoints.push([t, Number(botC)]);
                }
            }
        }

        // точная кривая по формуле регулятора, если расчёт её дал (иначе — по шагам расчёта)
        const curve = hist2D.heaterCurveC;
        graphsHeaterRaw.push(
            { name: "Top Heater", points: curve?.top?.length ? curve.top : topHeaterPoints, typeKey: "topHeater" },
            { name: "Bottom Heater", points: curve?.bottom?.length ? curve.bottom : bottomHeaterPoints, typeKey: "bottomHeater" }
        );
    }

    return {
        thickness,
        width,
        matKFactor,
        xCoordinatesMm,
        bendZoneHalfWidth,
        bendZoneLevel,
        formingFractionY,
        vertPointsHeating,
        vertPointsPause,
        vertNodesHeating,
        vertNodesPause,
        rawHorTopH, rawHorMidH, rawHorBotH,
        rawHorTopP, rawHorMidP, rawHorBotP,
        contourGraphsRaw,
        fillPolygonsRaw,
        fillPolygonsByPhase,
        sectionFields,
        graphsChart2Raw,
        graphsHeaterRaw,
        heatingDeltaT,
        pauseDeltaT
    };
}