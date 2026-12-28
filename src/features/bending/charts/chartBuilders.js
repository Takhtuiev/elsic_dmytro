import { alpha } from "@mui/material/styles";
import {
    temperatureAxis,
    temperatureLevelColor,
    temperatureZoneLegendItem,
    temperatureZoneStyle
} from "./temperatureZones";
import { niceStep } from "../../../shared/charts/chartMath";
import { formatNumber } from "../../../shared/i18n/format";
import {
    chartDataCH1,
    chartDataCH2, chartDataCH3, chartDataCH4
} from "../data/machineChartData";

export const extractThemeColors = (palette) => ({
    textPrimary: palette.text.primary,
    textSecondary: palette.text.secondary,
    textDisabled: palette.text.disabled,
    primaryMain: palette.primary.main,
    warningMain: palette.warning.main,
    warningDark: palette.warning.dark,
    errorMain: palette.error.main,
    errorDark: palette.error.dark,
    successMain: palette.success.main,
    successDark: palette.success.dark,
    infoMain: palette.info.main,
    divider: palette.divider,
});

export const getLayerColors = (colors) => ({
    top: colors.warningMain,
    center: colors.successMain,
    bottom: colors.errorMain,
});

// Ось температуры материала: зоны и границы — единая схема из temperatureZones.js
export const createTemperatureYAxis = (material, colors) => temperatureAxis(material, colors);

const createHorizontalXAxis = (width, colors) => ({
    unit: "mm",
    lines: width > 0 ? [{ value: 0, color: colors.textSecondary, priority: 20 }] : [],
    ranges: []
});

// Пункт легенды — образец линии
const lineItem = (label, color, lineWidth = 1.5, extra) => ({ label, color, lineWidth, line: true, ...extra });
const layerLegend = (layerColors, t) => [
    lineItem(t("charts.top"), layerColors.top),
    lineItem(t("charts.middle"), layerColors.center),
    lineItem(t("charts.bottom"), layerColors.bottom)
];

const fmtMm = (v) => formatNumber(v, 1);

/**
 * Гибочная зона на графике «Temperature across width».
 * - фактическая зона (вся толщина ≥ уровня): зелёная заливка + сплошные границы со значением на оси;
 * - требуемая зона θ·(r + K·t): пунктир без значений на оси. Цвет — общая оценка зоны (requiredColor), та же,
 *   что у показателя «Bending zone»; недостающие полосы между зоной и пунктиром залиты этим же цветом.
 * Ширины — в легенде в строке заголовка (рядом с переключателем вида), а не поверх кривых.
 * Порог по температуре уже виден горизонтальной полосой окна формования.
 */
export const withBendZoneOverlay = (chart, { halfWidth, requiredWidth, requiredColor, colors, t }) => {
    if (!chart?.axes?.x) return chart;
    const hasZone = Number.isFinite(halfWidth) && halfWidth > 0;
    const hasRequired = Number.isFinite(requiredWidth) && requiredWidth > 0;
    if (!hasZone && !hasRequired) return chart;

    const zoneHalf = hasZone ? halfWidth : 0;
    const reqHalf = hasRequired ? requiredWidth / 2 : 0;
    const short = hasRequired && reqHalf > zoneHalf + 1e-9;
    const ok = colors.successMain;
    const bad = colors.errorMain;
    const reqColor = short ? requiredColor || bad : ok;
    const FILL = 0.08;
    const REQUIRED_DASH = "2 3";

    const lines = [];
    const ranges = [];
    const legend = [
        hasZone
            ? { label: t("charts.zoneWidth", { w: fmtMm(2 * zoneHalf) }), color: ok, opacity: FILL * 2.5, stroke: ok }
            : { label: t("charts.noZone"), color: bad, opacity: FILL * 2.5, stroke: bad },
        hasRequired && { label: t("charts.required", { w: fmtMm(requiredWidth) }), color: reqColor, opacity: 0, stroke: reqColor, dashArray: REQUIRED_DASH, textColor: short ? reqColor : undefined },
    ].filter(Boolean);

    if (hasZone) {
        lines.push(
            { value: -zoneHalf, color: ok, lineWidth: 0.5, dashArray: "none", opacity: 1 },
            { value: zoneHalf, color: ok, lineWidth: 0.5, dashArray: "none", opacity: 1 }
        );
        ranges.push({ from: -zoneHalf, to: zoneHalf, color: ok, opacity: FILL });
    }
    if (hasRequired) {
        lines.push(
            { value: -reqHalf, color: reqColor, lineWidth: 1, dashArray: REQUIRED_DASH, opacity: 0.85, axisMark: false },
            { value: reqHalf, color: reqColor, lineWidth: 1, dashArray: REQUIRED_DASH, opacity: 0.85, axisMark: false }
        );
        if (short) {
            // Недостающая ширина: с обеих сторон от фактической зоны (или вся требуемая, если зоны нет)
            ranges.push(...(hasZone
                ? [{ from: -reqHalf, to: -zoneHalf, color: reqColor, opacity: FILL }, { from: zoneHalf, to: reqHalf, color: reqColor, opacity: FILL }]
                : [{ from: -reqHalf, to: reqHalf, color: bad, opacity: FILL }]));
        }
    }

    const applyOverlay = (targetAxes) => {
        if (!targetAxes?.x) return targetAxes;
        return {
            ...targetAxes,
            x: {
                ...targetAxes.x,
                lines: [...(targetAxes.x.lines || []), ...lines],
                ranges: [...(targetAxes.x.ranges || []), ...ranges],
            },
        };
    };

    return {
        ...chart,
        legend: [...(chart.legend || []), ...legend],
        axes: applyOverlay(chart.axes),
        ...(Array.isArray(chart.views)
            ? { views: chart.views.map((v) => (v.axes ? { ...v, axes: applyOverlay(v.axes) } : v)) }
            : {}),
    };
};

/**
 * Зона деформации на «Cross-section isotherms»: материал, который уходит в гиб.
 * В плоской заготовке это полоса ширины W = θ·(r + K·t) по нейтральному слою (плоские сечения
 * остаются плоскими — границы вертикальные по всей толщине). Границы — пунктиром поверх изотерм
 * со значением ±W/2 на оси, ширина — в легенде. Если зона шире видимой части сечения, ось
 * расширяется, чтобы границы были видны. bendNumber — номер гиба в подписи (если гибов несколько).
 */
export const withDeformationZoneOverlay = (chart, { width, bendNumber, colors, t }) => {
    if (!chart?.axes?.x || !(Number.isFinite(width) && width > 0)) return chart;
    const half = width / 2;
    const color = colors.textPrimary;
    const DASH = "6 3";
    const lines = [-half, half].map((value) => ({ value, color, lineWidth: 1.2, dashArray: DASH, opacity: 0.9, priority: 30 }));
    const zoneLegend = { label: t(bendNumber ? "charts.deformationBend" : "charts.deformation", { n: bendNumber, w: fmtMm(width) }), color, opacity: 0, stroke: color, dashArray: DASH };
    const MARGIN = 1.1;   // запас за границей зоны, если её не видно

    const applyAxes = (axes) => {
        if (!axes?.x) return axes;
        const x = axes.x;
        const needed = half * MARGIN;
        return {
            ...axes,
            x: {
                ...x,
                min: Number.isFinite(x.min) ? Math.min(x.min, -needed) : x.min,
                max: Number.isFinite(x.max) ? Math.max(x.max, needed) : x.max,
                lines: [...(x.lines || []), ...lines]
            }
        };
    };

    return {
        ...chart,
        axes: applyAxes(chart.axes),
        legend: [...(chart.legend || []), zoneLegend],
        ...(Array.isArray(chart.views)
            ? { views: chart.views.map((v) => ({
                ...v,
                ...(v.axes ? { axes: applyAxes(v.axes) } : {}),
                ...(v.legend ? { legend: [...v.legend, zoneLegend] } : {})
            })) }
            : {})
    };
};

const getContoursHalfWidth = (width, contourGraphsRaw) => {
    // Без промежуточных массивов и Math.max(...): на больших контурах это переполняет стек
    let maxAbsX = -Infinity;
    for (const g of contourGraphsRaw || []) {
        for (const p of g.points || []) {
            if (Array.isArray(p) && Number.isFinite(p[0]) && Math.abs(p[0]) > maxAbsX) {
                maxAbsX = Math.abs(p[0]);
            }
        }
    }
    const maxXRaw = Number.isFinite(maxAbsX) ? maxAbsX : width > 0 ? width / 2 : 15;
    const step = niceStep(maxXRaw * 2, 8);
    return Math.ceil(maxXRaw / step) * step;
};

const createContoursAxes = (roundedXMax, lastXCoord, kFactor, colors) => {
    const xLines = [{ value: 0, color: colors.textSecondary, priority: 20 }];

    return {
        x: { unit: "mm", min: -roundedXMax, max: roundedXMax, lines: xLines, ranges: [] },
        y: {
            unit: "mm",
            min: lastXCoord,
            max: 0,
            // Нейтральная ось K·t — первой: из совпадающих по значению линий график показывает
            // первую, и при K = 0.5 синяя линия K иначе скрывалась бы линией середины.
            lines: [
                { value: lastXCoord * kFactor, color: colors.infoMain },
                { value: lastXCoord / 2, color: alpha(colors.divider, 0.3) },
            ],
            ranges: [],
        },
    };
};

// Общая шкала температур для графиков процесса («по времени» и «по ширине»): одни и те же
// температуры должны читаться одинаково. Диапазон — все кривые обоих графиков и окно
// формования; над максимумом — не меньше половины шага, края округлены до этого шага.
// toleranceC — заявленная погрешность расчёта: отклонения данных за деление шкалы меньше неё
// неотличимы от численного шума (напр. центр на первом шаге 19.99994 °C при начальных 20 °C)
// и не должны добавлять пустое деление.
const PROCESS_CURVE_KEYS = ["rawHorTopH", "rawHorMidH", "rawHorBotH", "rawHorTopP", "rawHorMidP", "rawHorBotP"];
// Края шкалы округляются до шага ~1/10 диапазона: «красиво», но без пустых полос
const PROCESS_AXIS_ROUNDING_DIVISIONS = 10;
const PROCESS_AXIS_TOP_HEADROOM_STEPS = 0.5;   // над максимумом — не меньше половины шага
export const processTemperatureAxis = (rawData, baseYAxis, toleranceC = 0) => {
    let lo = Infinity, hi = -Infinity;
    const take = (points) => {
        for (const p of points || []) {
            if (Array.isArray(p) && Number.isFinite(p[1])) {
                if (p[1] < lo) lo = p[1];
                if (p[1] > hi) hi = p[1];
            }
        }
    };
    for (const g of rawData?.graphsChart2Raw || []) take(g.points);
    for (const key of PROCESS_CURVE_KEYS) take(rawData?.[key]);
    const dataHi = hi;
    for (const r of baseYAxis.ranges || []) {
        if (r.extendDomain === false) continue;
        for (const v of [r.from, r.to]) {
            if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
        }
    }
    if (!(hi > lo)) return baseYAxis;
    const step = niceStep(hi - lo, PROCESS_AXIS_ROUNDING_DIVISIONS);
    if (Number.isFinite(dataHi)) hi = Math.max(hi, dataHi + step * PROCESS_AXIS_TOP_HEADROOM_STEPS);
    const tol = Number.isFinite(toleranceC) && toleranceC > 0 ? toleranceC : 0;
    return { ...baseYAxis, min: Math.floor((lo + tol) / step + 1e-9) * step, max: Math.ceil((hi - tol) / step - 1e-9) * step };
};

export const buildTimeDynamicsChart = (rawData, heatTimeSec, processYAxis, colors, layerColors, t) => {
    const empty = { graphs: [], axes: { x: { unit: "s", lines: [], ranges: [] }, y: processYAxis } };
    if (!rawData?.graphsChart2Raw) return empty;

    // нагрев — сплошная линия, пауза — с отметками
    const style = (layer, color, isPause) => ({ name: t(isPause ? "charts.inPause" : "charts.inHeating", { name: t(`charts.${layer}`) }), color, opacity: 1, lineWidth: 1, showMarker: isPause });
    const styleMap = {
        frontHeat: style("top", layerColors.top, false),
        centerHeat: style("middle", layerColors.center, false),
        backHeat: style("bottom", layerColors.bottom, false),
        frontCool: style("top", layerColors.top, true),
        centerCool: style("middle", layerColors.center, true),
        backCool: style("bottom", layerColors.bottom, true)
    };

    return {
        graphs: rawData.graphsChart2Raw.map((g) => ({ ...g, ...styleMap[g.typeKey] })),
        legend: layerLegend(layerColors, t),
        axes: {
            x: { unit: "s", lines: [{ value: heatTimeSec, color: colors.textSecondary }], ranges: [] },
            y: processYAxis,
        },
    };
};

const MACHINE_CHARTS = {
    // top/bottom — исправленная запись логгера
    "H.P. Burger Line 1": { offsetSeconds: 105, top: chartDataCH1, bottom: chartDataCH2 },
    "Line 2":             { offsetSeconds: 27,  top: chartDataCH3, bottom: chartDataCH4 },
};

export const buildHeaterDynamicsChart = (
    rawData,
    colors,
    layerColors,
    machineName,
    pidPhaseOffsetSeconds,
    t
) => {
    // null — ТЭНы на средней температуре: запись со станка привязана к фазе и не сравнима
    const defaultAxes = {
        // данные нагревателей заканчиваются вместе с нагревом — отметка его конца совпала бы с рамкой
        x: { unit: "s", lines: [], ranges: [] },
        y: { unit: "°", lines: [], ranges: [] },
    };

    if (!rawData?.graphsHeaterRaw?.length) {
        return { graphs: [], axes: defaultAxes };
    }

    const maxTime = rawData.graphsHeaterRaw.reduce((max, graph) => {
        const lastPoint = graph.points?.[graph.points.length - 1];
        return lastPoint && lastPoint[0] > max ? lastPoint[0] : max;
    }, 0);

    const styleMap = {
        // кривая ТЭНа построена по формуле регулятора — узлов расчёта на ней нет
        topHeater:    { name: t("charts.topHeater"), color: layerColors.top,    opacity: 1, lineWidth: 1.5, showMarker: false, dots: false },
        bottomHeater: { name: t("charts.bottomHeater"), color: layerColors.bottom, opacity: 1, lineWidth: 1.5, showMarker: false, dots: false },
    };

    const heaterGraphs = rawData.graphsHeaterRaw.map((g) => ({ ...g, ...styleMap[g.typeKey] }));

    const legend = [lineItem(t("charts.topHeater"), layerColors.top), lineItem(t("charts.bottomHeater"), layerColors.bottom)];
    const config = pidPhaseOffsetSeconds === null ? null : MACHINE_CHARTS[machineName];
    if (!config) {
        return { graphs: heaterGraphs, legend, axes: defaultAxes };
    }

    // Суммируем базовую точку синхронизации (105 или 27) и динамическое смещение станка
    const totalOffset = config.offsetSeconds + (Number.isFinite(pidPhaseOffsetSeconds) ? pidPhaseOffsetSeconds : 0);

    const sliceAndShiftPoints = (points) =>
        points
            .filter(([time]) => time >= totalOffset && time <= totalOffset + maxTime)
            .map(([time, temp]) => [time - totalOffset, temp]);

    const extraGraphs = [
        {
            name: t("charts.measured", { name: t("charts.top") }),
            points: sliceAndShiftPoints(config.top),
            color: layerColors.top,
            opacity: 0.85,
            lineWidth: 0.5,
            showMarker: false,
        },
        {
            name: t("charts.measured", { name: t("charts.bottom") }),
            points: sliceAndShiftPoints(config.bottom),
            color: layerColors.bottom,
            opacity: 0.85,
            lineWidth: 0.5,
            showMarker: false,
        },
    ];


    return {
        graphs: [...heaterGraphs, ...extraGraphs],
        legend: [...legend, lineItem(t("charts.thinMeasured"), colors.textSecondary, 0.5)],
        axes: defaultAxes,
    };
};

// processYAxis — общая шкала графиков процесса (processTemperatureAxis), для графика по ширине
export const buildSpatialCharts = (rawData, baseYAxis, processYAxis, kFactor, colors, layerColors, t) => {
    const chart3YAxis = processYAxis;

    if (!rawData) {
        return {
            bendZoneHalfWidth: null,
            bendZoneLevel: null,
            verticalSlice: { graphs: [], axes: { x: { unit: "mm", lines: [], ranges: [] }, y: baseYAxis } },
            horizontalWidth: { graphs: [], axes: { x: { unit: "mm", lines: [], ranges: [] }, y: chart3YAxis } },
            contours2D: {
                graphs: [],
                showLabels: false,
                showPoints: false,
                axes: { x: { unit: "mm", lines: [], ranges: [] }, y: { unit: "mm", min: -10, max: 0, lines: [], ranges: [] } },
                fillPolygons: [],
            },
        };
    }

    const {
        thickness, width, bendZoneHalfWidth, bendZoneLevel,
        vertPointsHeating, vertPointsPause, vertNodesHeating, vertNodesPause,
        rawHorTopH, rawHorMidH, rawHorBotH,
        rawHorTopP, rawHorMidP, rawHorBotP,
        contourGraphsRaw, fillPolygonsRaw, fillPolygonsByPhase, sectionFields, xCoordinatesMm,
    } = rawData;

    // Изотермы: после паузы (момент гибки) — сплошные, в конце нагрева — тонкие штриховые
    // Изотермы выбранной фазы — сплошные и толще, другой фазы — тонкие штриховые
    const styleContours = (activePhase) => (contourGraphsRaw || []).map((g) => {
        const active = g.phase === activePhase;
        return {
            ...g,
            color: temperatureLevelColor(g.name, colors),
            lineWidth: active ? 1.4 : 0.8,
            opacity: active ? 0.95 : 0.55,
            dashArray: active ? null : "3 2",
            showMarker: false,
        };
    });

    // Зоны по температуре — единая схема (temperatureZones.js)
    const styleZones = (raw) => (raw || []).map((p) => ({ ...p, ...temperatureZoneStyle(p.name, colors) }));
    const zoneLegend = (zones) => zones.map((p) => temperatureZoneLegendItem({ key: p.name, lo: p.lo, hi: p.hi }, colors));

    // Два вида: зоны после паузы (момент гибки, по умолчанию) и в конце нагрева
    const zonesByPhase = {
        Pause: styleZones(fillPolygonsByPhase?.Pause ?? fillPolygonsRaw),
        Heating: styleZones(fillPolygonsByPhase?.Heating),
    };
    const contourViews = [
        // probe: при наведении — координаты курсора и температура сечения в этой точке
        { key: "Pause", label: t("charts.pause"), fillPolygons: zonesByPhase.Pause, legend: zoneLegend(zonesByPhase.Pause), graphs: styleContours("Pause"), probe: { field: sectionFields?.Pause, unit: "°", decimals: 1 } },
        { key: "Heating", label: t("charts.heating"), fillPolygons: zonesByPhase.Heating, legend: zoneLegend(zonesByPhase.Heating), graphs: styleContours("Heating"), probe: { field: sectionFields?.Heating, unit: "°", decimals: 1 } },
    ].filter((v) => v.fillPolygons.length || v.key === "Pause");
    const contourGraphs = contourViews[0].graphs;
    const fillPolygons = contourViews[0].fillPolygons;
    const legend = contourViews[0].legend;
    const probe = contourViews[0].probe;

    const lastXCoord = Array.isArray(xCoordinatesMm) && xCoordinatesMm.length > 0 ? xCoordinatesMm[xCoordinatesMm.length - 1] : -10;
    const contoursHalfWidth = getContoursHalfWidth(width, contourGraphsRaw);
    const fullWidthXAxis = createHorizontalXAxis(width, colors);
    const croppedWidthXAxis = { ...fullWidthXAxis, min: -contoursHalfWidth, max: contoursHalfWidth };

    return {
        bendZoneHalfWidth,
        bendZoneLevel,
        verticalSlice: {
            legend: [lineItem(t("charts.endOfHeating"), colors.textSecondary, 1.2), lineItem(t("charts.afterPause"), colors.textPrimary, 2)],
            graphs: [
                // конец нагрева — серая тонкая, после паузы (момент гибки, главная) — тёмная толстая
                { name: t("charts.endOfHeating"), points: vertPointsHeating || [], nodePoints: vertNodesHeating, color: colors.textSecondary, opacity: 1, lineWidth: 1.2 },
                { name: t("charts.afterPause"), points: vertPointsPause || [], nodePoints: vertNodesPause, color: colors.textPrimary, opacity: 1, lineWidth: 1.8 },
            ],
            axes: {
                x: { unit: "mm", lines: [{ value: thickness * kFactor, color: colors.infoMain }, { value: thickness / 2, color: colors.textSecondary }], ranges: [] },
                y: baseYAxis,
            },
        },
        horizontalWidth: {
            legend: [...layerLegend(layerColors, t), lineItem(t("charts.thinEnd"), colors.textSecondary, 0.6)],
            graphs: [
                { name: t("charts.inHeating", { name: t("charts.top") }), points: rawHorTopH || [], color: layerColors.top,    opacity: 0.8, lineWidth: 0.6 },
                { name: t("charts.inHeating", { name: t("charts.middle") }), points: rawHorMidH || [], color: layerColors.center, opacity: 0.8, lineWidth: 0.6 },
                { name: t("charts.inHeating", { name: t("charts.bottom") }), points: rawHorBotH || [], color: layerColors.bottom, opacity: 0.8, lineWidth: 0.6 },
                { name: t("charts.inPause", { name: t("charts.top") }), points: rawHorTopP || [], color: layerColors.top,    opacity: 1, lineWidth: 1.2 },
                { name: t("charts.inPause", { name: t("charts.middle") }), points: rawHorMidP || [], color: layerColors.center, opacity: 1, lineWidth: 1.2 },
                { name: t("charts.inPause", { name: t("charts.bottom") }), points: rawHorBotP || [], color: layerColors.bottom, opacity: 1, lineWidth: 1.2 },
            ],
            axes: {
                x: croppedWidthXAxis,
                y: chart3YAxis,
            },
            views: [
                { key: "cropped", label: t("charts.zone"), axes: { x: croppedWidthXAxis, y: chart3YAxis } },
                { key: "full", label: t("charts.full"), axes: { x: fullWidthXAxis, y: chart3YAxis } },
            ],
            defaultView: "cropped",
        },
        contours2D: {
            graphs: contourGraphs,
            showLabels: false,
            showPoints: false,
            axes: createContoursAxes(contoursHalfWidth, lastXCoord, kFactor, colors),
            fillPolygons,
            legend,
            probe,
            // Переключатель вида над графиком: каждый вид заменяет graphs / fillPolygons / legend
            views: contourViews.length > 1 ? contourViews : undefined,
            defaultView: "Pause",
        },
    };
};
