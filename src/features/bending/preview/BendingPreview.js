import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, ButtonBase, Checkbox, IconButton, LinearProgress, ListItemText, Menu, MenuItem, Typography, useTheme } from "@mui/material";
import EditIcon from "@mui/icons-material/EditOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import { alpha } from "@mui/material/styles";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";

import BendProfileRender from "./BendProfileRender";
import { DrawingGrid, useDrawingGrid } from "./DrawingGrid";
import { prepareSvgLayers } from "./prepareSvgLayers";
import SvgLineChart from "../../../shared/charts/SvgLineChart";
import { validateProfile } from "../geometry/profileValidation";
import { modelMessage } from "../simulation/modelMessage";
import { formatDate, formatDuration, formatNumber, unitText } from "../../../shared/i18n/format";
import { calculatePlasticZoneWidth, calculateRequiredZoneWidth, findGoverningBend, formingFractionWithin } from "../simulation/bendingMetrics";
import { useAuth } from "../../../shared/auth/AuthProvider";
import { useHeatingSimulation } from "../simulation/useHeatingSimulation";
import { physicsProfileOf } from "../simulation/physicsProfile";
import { resolveMachine, useCatalog } from "../data/catalog";
import Figure from "../ui/Figure";
import { ChartCard, NUMERIC_SX, SectionHeader, TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { ACCURACY_MODES, FORMING_CENTER_TARGET, HEATING_TIME_SENSITIVITY_WARNING_S_PER_K } from "../simulation/heating2DModel";
import {
    extractThemeColors,
    getLayerColors,
    createTemperatureYAxis,
    buildTimeDynamicsChart,
    buildHeaterDynamicsChart,
    buildSpatialCharts,
    processTemperatureAxis,
    withBendZoneOverlay,
    withDeformationZoneOverlay
} from "../charts/chartBuilders";

// Доля толщины на краю требуемой зоны, не холоднее нижней температуры формования: от ENOUGH — как полная
// зона (зелёный), от NEARLY_FULL — предупреждение (жёлтый), меньше — ошибка (красный)
const ENOUGH_THICKNESS = 0.95;
const NEARLY_FULL_THICKNESS = 0.8;

// Графики в порядке показа; needs2D — в 1D-модели данных по ширине нет
const CHARTS = [
    { key: "slice", title: "charts.slice" },
    { key: "contours", title: "charts.contours", needs2D: true },
    { key: "heaters", title: "charts.heaters" },
    { key: "time", title: "charts.time" },
    { key: "width", title: "charts.width", needs2D: true }
];
const NO_CHARTS = [];

// Меню «Charts»: какие графики показывать; не закрывается после каждой галочки
const ChartsMenu = ({ hidden, has2D, onToggle, saveError }) => {
    const { t } = useTranslation();
    const [anchor, setAnchor] = useState(null);
    const available = CHARTS.filter((c) => has2D || !c.needs2D);
    const shown = available.filter((c) => !hidden.includes(c.key)).length;
    return (
        <Box className="no-print">
            <Button
                size="small"
                endIcon={<KeyboardArrowDownIcon />}
                aria-haspopup="menu"
                aria-expanded={Boolean(anchor)}
                onClick={(e) => setAnchor(e.currentTarget)}
                sx={{ textTransform: "none", py: 0, minHeight: 0, fontSize: "0.78rem", [TOUCH]: { minHeight: TOUCH_SIZE } }}
            >
                {t("charts.menu", { shown, all: available.length })}
            </Button>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
                  anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
                {CHARTS.map((c) => {
                    const unavailable = c.needs2D && !has2D;
                    const checked = !unavailable && !hidden.includes(c.key);
                    return (
                        <MenuItem key={c.key} dense role="menuitemcheckbox" aria-checked={checked} disabled={unavailable} onClick={() => onToggle(c.key)}>
                            <Checkbox size="small" checked={checked} tabIndex={-1} disableRipple sx={{ p: 0.5, mr: 0.5 }} />
                            <ListItemText primary={t(c.title)} secondary={unavailable ? t("heating.needs2D") : undefined} />
                        </MenuItem>
                    );
                })}
                {saveError && (
                    <Typography component="li" sx={{ px: 2, py: 0.75, fontSize: "0.75rem", color: "warning.main", maxWidth: 260 }}>
                        {t("common.notSavedToAccount")}
                    </Typography>
                )}
            </Menu>
        </Box>
    );
};

// Одна оценка зоны — у показателя и у требуемой ширины на графике
const ZONE_VERDICT = { success: "heating.zoneOk", warning: "heating.zoneLimit", error: "heating.zoneNarrow" };

const CHART_HEIGHT = 200;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fixed = (v, digits) => (isNum(v) ? formatNumber(v, digits) : null);


// --- Шапка: деталь, материал и состояние расчёта ------------------------------

const StatusBadge = ({ isCalculating, progress, status }) => {
    const { t } = useTranslation();
    const tone = isCalculating ? "info" : status?.type === "error" ? "error" : status?.type === "warn" ? "warning" : "success";
    const text = isCalculating ? `${progress}%` : status?.type === "error" ? t("view.error") : status?.type === "warn" ? t("view.warning") : status ? t("view.ready") : "—";
    return (
        <Box
            sx={(theme) => ({
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                px: 1,
                py: 0.25,
                borderRadius: 10,
                fontSize: "0.75rem",
                fontWeight: 600,
                ...NUMERIC_SX,
                color: theme.palette[tone].main,
                bgcolor: alpha(theme.palette[tone].main, 0.1)
            })}
        >
            <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: `${tone}.main` }} />
            {text}
        </Box>
    );
};

// Для чего расчёт: деталь, материал, машина. Нажатие на деталь — правка имени, на материал и машину — выбор на месте
// (openChoice(вид) — обработчик нажатия, openedChoice — чей список открыт). В узком блоке материал и машина — второй строкой;
// ширина берётся у самого блока, а не у экрана: на бумагу с телефона он выводится широким. На бумаге вместо «Готово» —
// дата, а у машины её данные, от которых зависят размеры
const NARROW_HEADER = "@container (max-width: 34rem)";
const PartHeader = React.memo(({ partName, materialName, machine, isCalculating, progress, status, onEditField, openChoice, openedChoice }) => {
    const { t } = useTranslation();
    const isReady = !isCalculating && status?.type === "ok";
    return (
        <Box sx={{ containerType: "inline-size", flexShrink: 0 }}>
            <Box className="bend-preview-header" sx={{ px: 1.5, py: 0.75, display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 3, rowGap: 0.5, borderBottom: "1px solid", borderColor: "divider" }}>
                <ButtonBase
                    title={partName}
                    onClick={() => onEditField("name")}
                    sx={{ gap: 0.75, minWidth: 0, borderRadius: 1, justifyContent: "flex-start", [NARROW_HEADER]: { flex: 1, [TOUCH]: { minHeight: 32 } } }}
                >
                    <Typography component="span" noWrap sx={{ fontSize: "1.1rem", fontWeight: 700, lineHeight: 1.3 }}>{partName || t("part.untitled")}</Typography>
                    <EditIcon className="no-print" sx={{ fontSize: "1rem", color: "primary.main" }} />
                </ButtonBase>
                <Box sx={{ display: "flex", alignItems: "center", columnGap: 3, minWidth: 0, [NARROW_HEADER]: { order: 1, width: "100%", columnGap: "14px", "--plate": "5px", "--figure-size": "0.8rem" } }}>
                    <Figure isName label={t("material.title")} value={materialName || "—"} title={materialName} isOpen={openedChoice === "material"} onClick={openChoice("material")} />
                    <Figure isName label={t("machine.title")} value={machine?.name || "—"} title={machine?.name} isOpen={openedChoice === "machine"} onClick={openChoice("machine")} />
                    {isNum(machine?.rTool) && <Figure className="print-only" label={`${t("machine.toolRadius")}, ${t("units.mm")}`} value={formatNumber(machine.rTool)} />}
                    {isNum(machine?.kFactor) && <Figure className="print-only" label={t("machine.kFactor")} value={formatNumber(machine.kFactor)} />}
                </Box>
                <Box sx={{ ml: "auto", flexShrink: 0 }}>
                    <Box className={isReady ? "no-print" : undefined}><StatusBadge isCalculating={isCalculating} progress={progress} status={status} /></Box>
                    {isReady && <Typography className="print-only" sx={{ fontSize: "0.8rem", color: "text.secondary" }}>{formatDate(Date.now())}</Typography>}
                </Box>
            </Box>
        </Box>
    );
});
PartHeader.displayName = "PartHeader";

// --- Сообщение о проблеме -----------------------------------------------------

const Notice = ({ type, children }) => {
    const tone = type === "error" ? "error" : "warning";
    const Icon = type === "error" ? ErrorOutlineIcon : WarningAmberIcon;
    return (
        <Box
            role="status"
            sx={(theme) => ({
                mx: 1.5,
                mt: 1,
                px: 1.25,
                py: 0.75,
                display: "flex",
                alignItems: "center",
                gap: 1,
                borderRadius: 1,
                border: "1px solid",
                borderColor: alpha(theme.palette[tone].main, 0.5),
                bgcolor: alpha(theme.palette[tone].main, 0.07),
                color: `${tone}.main`,
                fontSize: "0.8rem",
                fontWeight: 500
            })}
        >
            <Icon fontSize="small" />
            <Box sx={{ color: "text.primary" }}>{children}</Box>
        </Box>
    );
};

// --- Решение: точность и параметры расчёта -------------------------------------

// Части оценки ошибки
const ERROR_PARTS = [
    { key: "timeC", label: "solution.errTime" },
    { key: "thicknessC", label: "solution.errThickness" },
    { key: "widthC", label: "solution.errWidth" },
    { key: "picardC", label: "solution.errIterations" }
];

// Целое с разделением разрядов узким пробелом: 20 368 581
const formatGrouped = (v) => (isNum(v) ? Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F") : null);

const PanelTitle = ({ children, aside }) => (
    <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, mb: 0.5 }}>
        <Typography
            sx={{
                fontSize: "0.75rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "text.secondary"
            }}
        >
            {children}
        </Typography>
        {aside && <Box sx={{ ml: "auto" }}>{aside}</Box>}
    </Box>
);

const Chip = ({ tone, children }) => (
    <Box
        component="span"
        sx={(theme) => ({
            ...NUMERIC_SX,
            display: "inline-flex",
            alignItems: "center",
            gap: 0.5,
            px: 0.75,
            py: 0.1,
            borderRadius: 0.75,
            fontSize: "0.75rem",
            fontWeight: 600,
            whiteSpace: "nowrap",
            color: tone ? `${tone}.main` : "text.secondary",
            bgcolor: tone ? alpha(theme.palette[tone].main, 0.1) : "action.hover"
        })}
    >
        {children}
    </Box>
);

// Ошибка против допуска: значение и плашка «сколько процентов допуска»
const ErrorValue = ({ value, unit, unitNote, digits, tolerance }) => {
    const { t } = useTranslation();
    const within = isNum(tolerance) ? value <= tolerance : null;
    return (
        <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.75, flexWrap: "wrap" }}>
            <Typography sx={{ ...NUMERIC_SX, fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.15 }}>
                ±{formatNumber(value, digits)}
                <Box component="span" sx={{ fontSize: "0.78rem", fontWeight: 400, color: "text.secondary", ml: 0.5 }}>{unitNote ?? unitText(unit)}</Box>
            </Typography>
            {within != null && (
                <Chip tone={within ? "success" : "warning"}>
                    {within ? "✓" : "▲"} {t("solution.ofTolerance", { p: Math.round((100 * value) / tolerance), tolerance: +tolerance.toFixed(3), unit: unitText(unit) })}
                </Chip>
            )}
        </Box>
    );
};

// Точность: ошибка температуры и её части в самой нагруженной точке (складываются как независимые — корень из суммы
// квадратов) — серой строкой в скобках; ошибка времени нагрева, если оно не задано; граница зоны — для справки
const AccuracyPanel = ({ accuracy }) => {
    const { t } = useTranslation();
    const bound = accuracy?.errorBoundC;
    if (!isNum(bound)) return null;
    const b = accuracy.errorBoundBreakdown;
    const shown = ERROR_PARTS.map((p) => ({ ...p, value: b && isNum(b[p.key]) ? Math.abs(b[p.key]) : null })).filter((p) => p.value != null);
    const perK = accuracy.heatingTimePerKelvinS;

    return (
        <Box sx={{ minWidth: 0 }}>
            <PanelTitle>{t("solution.accuracy")}</PanelTitle>
            <ErrorValue value={bound} unit="K" digits={3} tolerance={accuracy.errorTargetK} />
            {shown.length > 0 && (
                <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.25 }}>
                    ({shown.map((p, i) => (
                        <React.Fragment key={p.key}>
                            {i > 0 && ", "}
                            <Box component="span" sx={{ whiteSpace: "nowrap" }}>{`${t(p.label)} ${formatNumber(p.value, 3)}`}</Box>
                        </React.Fragment>
                    ))})
                </Typography>
            )}
            {isNum(accuracy.heatingTimeErrorS) && (
                <Box sx={{ mt: 0.5 }}>
                    <ErrorValue value={accuracy.heatingTimeErrorS} unit="s" unitNote={t("solution.sOfHeating")} digits={2} tolerance={accuracy.heatingTimeToleranceS} />
                </Box>
            )}
            {isNum(accuracy.bendZoneBoundaryPosMm) && isNum(accuracy.bendingZoneBoundaryErrorMm) && (
                <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.25 }}>
                    {t("solution.boundary", { w: formatNumber(accuracy.bendingZoneBoundaryErrorMm, 3) })}
                </Typography>
            )}
            {isNum(perK) && perK > HEATING_TIME_SENSITIVITY_WARNING_S_PER_K && (
                <Box sx={{ mt: 0.5 }}>
                    <Chip tone="warning">{t("solution.equilibrium", { s: Math.round(perK) })}</Chip>
                </Box>
            )}
        </Box>
    );
};

// Показатель: подпись сверху (обычным шрифтом — прописные только у заголовков), значение
// моноширинным, единица и пояснение в скобках — мельче и серым, sub — вторая строка пояснения
// hero — главная величина (как итоговая ошибка в Accuracy)
const Stat = ({ label, value, unit, note, sub, subTitle, tone, emphasis, hero, span, badge }) => (
    <Box sx={{ minWidth: 0, gridColumn: span ? `span ${span}` : undefined }}>
        <Typography noWrap sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4 }}>
            {label}
        </Typography>
        <Typography
            noWrap={!badge}
            sx={{
                ...NUMERIC_SX,
                fontSize: hero ? "1.25rem" : emphasis ? "0.95rem" : "0.85rem",
                fontWeight: hero || emphasis ? 700 : 600,
                color: tone ? `${tone}.main` : "text.primary",
                lineHeight: hero ? 1.15 : 1.35
            }}
        >
            {value ?? "—"}
            {unit && value != null && (
                <Box component="span" sx={{ fontWeight: 400, fontSize: "0.75rem", color: "text.secondary" }}>{` ${unitText(unit)}`}</Box>
            )}
            {note && (
                <Box component="span" sx={{ fontWeight: 400, fontSize: "0.75rem", color: "text.secondary" }}>{` (${note})`}</Box>
            )}
            {badge && <Box component="span" sx={{ ml: 0.75 }}>{badge}</Box>}
        </Typography>
        {sub && (
            <Typography title={subTitle} sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, overflowWrap: "anywhere" }}>
                {sub}
            </Typography>
        )}
    </Box>
);

// Крайние случаи по фазе регулятора: таблица «величина × min / mean / max». mean — основной расчёт
// (средняя температура ТЭНов, без колебаний), min и max — крайние фазы. Каждое значение — кнопка: все
// графики пересчитываются при его фазе (mean — основной расчёт); выбранный столбец подсвечен.
// Пока идёт фоновый обход — прогресс
const PHASE_VIEWS = [
    { key: "pmin", pick: (r) => r.peakSurface?.min },
    { key: "pmax", pick: (r) => r.peakSurface?.max },
    { key: "tmin", pick: (r) => r.targetValue?.min },
    { key: "tmax", pick: (r) => r.targetValue?.max }
];
// на телефоне — мельче и плотнее, чтобы таблица «Mean / min – max» влезла в ширину экрана (~320 px)
const CELL_FONT = { xs: "0.72rem", sm: "0.82rem" };
const PhaseCell = ({ value, selected, onClick, title, tone, big, stretch }) => (
    <ButtonBase
        onClick={onClick}
        title={title}
        sx={(theme) => ({
            justifyContent: "center", px: { xs: 0.5, sm: 1.25 }, py: 0.375, borderRadius: 1, minWidth: 0, width: "100%", whiteSpace: "nowrap",
            ...(stretch && { flexDirection: "column", alignItems: "stretch", height: "100%" }),
            // без фона: выбранная (её показывают графики) — синяя рамка, остальные — серая
            ...NUMERIC_SX, fontSize: big ? "1rem" : CELL_FONT, fontWeight: selected ? (big ? 700 : 600) : 400,
            color: tone ? theme.palette[tone].main : theme.palette.text.primary,
            border: "1px solid",
            borderColor: selected ? theme.palette.primary.main : theme.palette.divider,
            bgcolor: "transparent",
            transition: "border-color 120ms",
            "&:hover": { borderColor: selected ? theme.palette.primary.main : theme.palette.text.secondary }
        })}
    >
        {value}
        {tone && <WarningAmberIcon sx={{ fontSize: "0.9rem", ml: 0.25 }} />}
    </ButtonBase>
);

// Итог нагрева: строки — время нагрева и температура горячей поверхности (максимум за нагрев);
// столбец «Mean heaters» — основной расчёт (средняя температура ТЭНов, без колебаний), «By PID phase» —
// разброс min – max по фазе регулятора. Все значения — кнопки: выбранный случай показывают графики и
// показатели ниже; значения основного расчёта видны всегда. Пока идёт поиск по фазе — прогресс
// Вторая строка — величина, которой задана цель нагрева (targetValueC); при заданном времени — холодная точка
const TARGET_LABELS = { [FORMING_CENTER_TARGET]: "phase.meanAtBending", surfaceTemperature: "phase.surfaceAtEnd" };
const HeatingSummary = ({ mean, phaseRange, view, onChange, decompositionC, formingRangeC, targetType }) => {
    const { t } = useTranslation();
    // wrap — на узком экране подпись переносится, а не обрезается
    const caption = (text, sx, wrap) => (
        <Typography noWrap={!wrap} sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.3, ...(wrap && { whiteSpace: { xs: "normal", sm: "nowrap" } }), ...sx }}>{text}</Typography>
    );
    const limit = Number(decompositionC);
    const over = (v) => Number.isFinite(limit) && Number.isFinite(v) && v > limit;
    // величина цели вне допустимой зоны формования материала (T min … T max): ниже — лист недогрет
    const [formMin, formMax] = formingRangeC || [];
    const under = (v) => Number.isFinite(v) && ((Number.isFinite(formMin) && v < formMin) || (Number.isFinite(formMax) && v > formMax));
    const status = phaseRange?.status;
    const r = status === "done" ? phaseRange.range : null;
    const showPhase = status === "running" || (r && r.peakSurface?.min && r.peakSurface?.max);
    const rows = [
        { label: t("phase.hotSurface"), fmt: (v) => `${formatNumber(v, 1)} °C`, mean: mean?.peakC, min: r?.peakSurface?.min, max: r?.peakSurface?.max, kMin: "pmin", kMax: "pmax", checkLimit: true },
        { label: t(TARGET_LABELS[targetType] ?? "phase.coldPoint"), fmt: (v) => `${formatNumber(v, 1)} °C`, mean: mean?.targetC, min: r?.targetValue?.min, max: r?.targetValue?.max, kMin: "tmin", kMax: "tmax", checkUnder: true }
    ];
    const toneOf = (row, v) => (row.checkLimit && over(v) ? "error" : row.checkUnder && under(v) ? "warning" : undefined);
    const toneNote = (row, v) => (row.checkLimit && over(v) ? t("phase.aboveDecomposition", { t: limit })
        : row.checkUnder && under(v) ? (Number.isFinite(formMin) && v < formMin
            ? t("phase.underheated", { t: formMin })
            : t("phase.overheated", { t: formMax })) : "");
    const meanTitle = t("phase.meanHint");
    const extreme = (row, pt, k) => (pt
        ? <PhaseCell key={k} value={row.fmt(pt.value)} tone={toneOf(row, pt.value)}
                     selected={view === k} onClick={() => onChange(view === k ? null : k)}
                     title={t("phase.pointHint", { time: formatDuration(r.heatingTimeS), phase: formatDuration(pt.phase), side: pt.side ? t(pt.side === "top" ? "phase.sideTop" : "phase.sideBottom") : "", note: toneNote(row, pt.value) })} />
        : <span key={k} />);
    const pct = status === "running" && phaseRange.total ? Math.min(100, (100 * (phaseRange.done || 0)) / phaseRange.total) : 0;
    return (
        // на очень узком экране — прокрутка по горизонтали вместо обрезки
        <Box sx={(theme) => ({ gridColumn: "1 / -1", minWidth: 0, overflowX: "auto", pt: 1, borderTop: "1px solid", borderColor: theme.palette.divider })}
             title={r ? `${t("phase.rangeHint", { period: formatDuration(r.period), runs: r.runs })}${r.runs1D ? t("phase.rangeHint1D", { runs: r.runs1D }) : ""}` : undefined}>
            <Box sx={{
                display: "grid", columnGap: { xs: 0.25, sm: 0.5 }, rowGap: 0.5, alignItems: "center", justifyContent: "start", minWidth: 0,
                // на телефоне столбцы сжимаются до ширины значения (≈ 4.1rem), промежутки — меньше: вся таблица ≈ 270 px
                gridTemplateColumns: showPhase
                    ? { xs: "auto minmax(4.1rem, 9rem) 0 minmax(4.1rem, 8rem) 0.6rem minmax(4.1rem, 8rem)", sm: "auto 9rem 1.5rem 8rem 1.25rem 8rem" }
                    : { xs: "auto minmax(4.1rem, 9rem)", sm: "auto 9rem" }
            }}>
                <span />
                {caption(t("phase.mean"), { px: { xs: 0.5, sm: 1 } }, true)}
                {showPhase && <>
                    <span />
                    {caption(t("phase.byPhase"), { gridColumn: "span 3", px: { xs: 0.5, sm: 1 } }, true)}
                </>}
                {rows.map((row, i) => (
                    <React.Fragment key={row.label}>
                        {caption(row.label, { fontSize: "0.75rem", pr: { xs: 0.5, sm: 1.5 } }, true)}
                        {i === 0 && (
                            // одна кнопка на обе строки: время и температура основного расчёта — один случай
                            <Box sx={{ gridColumn: 2, gridRow: `2 / span ${rows.length}`, alignSelf: "stretch", display: "flex" }}>
                                <PhaseCell
                                    stretch
                                    selected={view == null}
                                    onClick={() => onChange(null)}
                                    title={meanTitle}
                                    value={rows.map((rw) => (
                                        <Box key={rw.label} component="span"
                                             sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                                                   fontSize: rw.big ? "1rem" : CELL_FONT, fontWeight: view == null ? (rw.big ? 700 : 600) : 400,
                                                   color: toneOf(rw, rw.mean) ? `${toneOf(rw, rw.mean)}.main` : "text.primary" }}>
                                            {Number.isFinite(rw.mean) ? rw.fmt(rw.mean) : "—"}
                                            {toneOf(rw, rw.mean) && <WarningAmberIcon sx={{ fontSize: "0.9rem", ml: 0.25 }} />}
                                        </Box>
                                    ))}
                                />
                            </Box>
                        )}
                        {showPhase && <span />}
                        {status === "running" && i === 0 && (
                            <Box sx={{ gridColumn: "4 / span 3", gridRow: `2 / span ${rows.length}`, display: "flex", alignItems: "center", gap: 1, px: 1 }}>
                                <LinearProgress variant="determinate" value={pct} sx={{ flexGrow: 1, height: 4, borderRadius: 2 }} />
                                <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", minWidth: "2.5em", textAlign: "right" }}>{Math.round(pct)}%</Typography>
                            </Box>
                        )}
                        {r && <>
                            {extreme(row, row.min, row.kMin)}
                            <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", textAlign: "center" }}>–</Typography>
                            {extreme(row, row.max, row.kMax)}
                        </>}
                    </React.Fragment>
                ))}
            </Box>
        </Box>
    );
};

// Число в подписи под значением: тем же размером и серым, как вся строка, но жирнее
const SubNum = ({ children }) => (
    <Box component="span" sx={{ fontWeight: 600 }}>{children}</Box>
);

// Настройка машины по гибам. На экране — кнопки гибов с углом, как на чертеже, и настройка выбранного: гибы делают по
// одному. Нажатие открывает вид гиба на чертеже; повторное — другой конец у упора, затем закрыть.
// На бумаге нажать нельзя — там настройка каждого гиба. stopLeg — какой конец детали стоит у упора
const SETUP_FIGURES = [
    { key: "stopPosition", label: "bends.stop", unit: "mm", digits: 2, hero: true },
    { key: "barLowering", label: "bends.bar", unit: "mm", digits: 2 },
    { key: "bendAngle", label: "bends.angle", unit: "°", digits: 1 }
];
const bendChipSx = { ...NUMERIC_SX, fontSize: "0.85rem", gap: 0.75, px: 1.25, minHeight: 32, borderRadius: 1, border: "1px solid", borderColor: "divider" };
const BendName = ({ row }) => <><b>B{row.index + 1}</b>{formatNumber(row.angle)}°</>;
const BendFigures = ({ row }) => {
    const { t } = useTranslation();
    const figures = [
        ...SETUP_FIGURES.map((f) => ({ ...f, label: t(f.label), value: fixed(row.params?.[f.key], f.digits) })),
        { key: "stopLeg", label: t("bends.atStop"), value: t("bends.legEnd", { n: row.stopLeg }) }
    ];
    return figures.map((f) => (
        <Box key={f.key}>
            <Typography noWrap sx={{ fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 }}>{f.label}</Typography>
            <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.9rem", fontWeight: f.hero ? 700 : 400, lineHeight: 1.3 }}>
                {f.value ?? "—"}{f.value && f.unit && (f.unit === "°" ? "°" : <Box component="span" sx={{ fontSize: "0.75rem", fontWeight: 400, color: "text.secondary" }}> {unitText(f.unit)}</Box>)}
            </Typography>
        </Box>
    ));
};
const BendSetupBar = ({ rows, onSelect }) => {
    const { t } = useTranslation();
    const selected = rows.find((r) => r.selected);
    return (
        <Box className="no-print" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 3, rowGap: 0.75, px: { xs: 0.75, sm: 1.5 }, pt: 1 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                {rows.map((r) => (
                    <ButtonBase
                        key={r.index}
                        aria-pressed={r.selected}
                        onClick={() => onSelect(r.index)}
                        title={r.selected ? t("bends.selectedHint") : t("bends.showHint", { n: r.index + 1 })}
                        sx={(theme) => ({
                            ...bendChipSx, [TOUCH]: { minHeight: TOUCH_SIZE },
                            ...(r.selected && { borderColor: "primary.main", color: "primary.main", bgcolor: alpha(theme.palette.primary.main, 0.1) }),
                            "&:hover": { borderColor: "primary.main" }
                        })}
                    >
                        <BendName row={r} />
                    </ButtonBase>
                ))}
            </Box>
            {selected && <Box sx={{ display: "flex", columnGap: { xs: 1.75, sm: 3 } }}><BendFigures row={selected} /></Box>}
        </Box>
    );
};
// Два гиба в ряд; одинаковые столбцы — числа стоят друг под другом
const BendSetupPrint = ({ rows }) => (
    <Box className="print-only">
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 4, rowGap: 1, px: 1.5, pt: 1 }}>
            {rows.map((r) => (
                <Box key={r.index} sx={{ display: "grid", gridTemplateColumns: "6rem repeat(4, minmax(0, 1fr))", columnGap: 1.5, alignItems: "center" }}>
                    <Box sx={{ ...bendChipSx, display: "flex", alignItems: "center", justifyContent: "center" }}><BendName row={r} /></Box>
                    <BendFigures row={r} />
                </Box>
            ))}
        </Box>
    </Box>
);

// Рамка секции с сеткой показателей
const StatPanel = ({ children, columns = "repeat(auto-fill, minmax(8.5rem, 1fr))" }) => (
    <Box
        sx={(theme) => ({
            // на телефоне — уже поля, чтобы содержимое (таблица нагрева) влезло в ширину экрана
            mx: { xs: 0.75, sm: 1.5 },
            px: { xs: 0.75, sm: 1.25 },
            py: 1,
            borderRadius: 1,
            border: "1px solid",
            borderColor: theme.palette.divider,
            bgcolor: "transparent",
            display: "grid",
            gridTemplateColumns: columns,
            columnGap: 2,
            rowGap: 1
        })}
    >
        {children}
    </Box>
);

const SolverPanel = ({ metrics }) => {
    const { t } = useTranslation();
    const { calculationTimeMs, iterations, cpuWorkloadUnits, grid } = metrics;
    const steps = iterations?.totalTimeSteps;
    const rejected = iterations?.rejectedTimeSteps;
    const picard = iterations?.totalPicardIterations;
    const split = grid && grid.nodesXHeating !== grid.nodesXPause;
    const meshValue = grid
        ? (split ? `${grid.nodesXHeating}→${grid.nodesXPause} × ${grid.nodesY}` : `${grid.nodesXHeating} × ${grid.nodesY}`)
        : null;

    return (
        <Box sx={{ minWidth: 0 }}>
            <PanelTitle>{t("solution.solver")}</PanelTitle>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", columnGap: 1.5, rowGap: 0.75 }}>
                <Stat label={split ? t("solution.meshBoth") : t("solution.mesh")} value={meshValue} />
                <Stat label={t("solution.steps")} value={isNum(steps) ? String(steps) : null} note={rejected > 0 ? t("solution.rejected", { n: rejected }) : undefined} />
                <Stat
                    label={t("solution.iterations")}
                    value={isNum(picard) ? String(picard) : null}
                    note={isNum(picard) && steps > 0 ? t("solution.perStep", { n: formatNumber(picard / steps, 1) }) : undefined}
                />
                <Stat label={t("solution.workload")} value={formatGrouped(cpuWorkloadUnits)} unit="ops" emphasis span={2} />
                <Stat label={t("solution.wallTime")} value={isNum(calculationTimeMs) ? calculationTimeMs.toFixed(0) : null} unit="ms" />
            </Box>
        </Box>
    );
};

// Секция «Solution»: точность слева, параметры решателя справа
// По умолчанию свёрнута; выбор запоминается в браузере (может быть недоступно — тогда по умолчанию)
const SOLUTION_OPEN_KEY = "bending.solution.open";
const readSolutionOpen = () => {
    try { return window.localStorage.getItem(SOLUTION_OPEN_KEY) === "1"; } catch { return false; }
};

const SolutionSection = React.memo(({ metrics, thickness }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(readSolutionOpen);
    const toggle = () => setOpen((v) => {
        try { window.localStorage.setItem(SOLUTION_OPEN_KEY, v ? "0" : "1"); } catch { /* недоступно */ }
        return !v;
    });
    if (!metrics) return null;
    const accuracy = metrics.accuracy;
    const summary = [
        isNum(accuracy?.errorBoundC) && `±${formatNumber(accuracy.errorBoundC, 3)} ${unitText("K")}`,
        isNum(accuracy?.heatingTimeErrorS) && `±${formatNumber(accuracy.heatingTimeErrorS, 2)} ${unitText("s")}`,
        isNum(metrics.calculationTimeMs) && `${metrics.calculationTimeMs.toFixed(0)} ${unitText("ms")}`
    ].filter(Boolean).join(" · ");
    const mode = ACCURACY_MODES.includes(accuracy?.accuracyMode) ? t(`sim.${accuracy.accuracyMode}`) : null;
    return (
        <Box className="no-print">
            <SectionHeader
                title={t("solution.title")}
                action={(
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        {!open && summary && (
                            <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary" }}>{summary}</Typography>
                        )}
                        {mode && (
                            <Box
                                component="span"
                                sx={(theme) => ({
                                    px: 0.75,
                                    py: 0.1,
                                    borderRadius: 0.75,
                                    fontSize: "0.75rem",
                                    fontWeight: 600,
                                    bgcolor: alpha(theme.palette.primary.main, 0.1),
                                    color: "primary.main"
                                })}
                            >
                                {mode}
                            </Box>
                        )}
                        <IconButton className="no-print" size="small" onClick={toggle} aria-label={open ? t("solution.collapse") : t("solution.expand")} aria-expanded={open} sx={{ p: 0.25 }}>
                            <ExpandMoreIcon fontSize="small" sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                        </IconButton>
                    </Box>
                )}
            />
            {open && <Box
                sx={{
                    mx: 1.5,
                    px: 1.25,
                    py: 1,
                    borderRadius: 1,
                    border: "1px solid",
                    borderColor: "divider",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))",
                    columnGap: 2.5,
                    rowGap: 1.25
                }}
            >
                <AccuracyPanel accuracy={accuracy} />
                <SolverPanel metrics={metrics} />
            </Box>}
        </Box>
    );
});
SolutionSection.displayName = "SolutionSection";

// --- Чертёж -------------------------------------------------------------------

// Узкий экран — нижний предел, компьютер — верхний
const DRAWING_HEIGHT = "clamp(220px, 42vw, 440px)";
const PORTRAIT = "@media (orientation: portrait)";

// Поле ввода размера, на который нажали: ближайший текст не дальше половины обычной кнопки; мышью — сам текст
function pressedField(drawing, { clientX, clientY, nativeEvent }) {
    let nearest = nativeEvent.pointerType === "mouse" ? 1 : TOUCH_SIZE / 2;
    let field = null;
    for (const text of drawing.querySelectorAll("text[data-field]")) {
        const box = text.getBoundingClientRect();
        const distance = Math.hypot(
            Math.max(box.left - clientX, 0, clientX - box.right),
            Math.max(box.top - clientY, 0, clientY - box.bottom)
        );
        if (distance < nearest) {
            nearest = distance;
            field = text.dataset.field;
        }
    }
    return field;
}

const BendingPreview = ({ profile, geometry, bendSetups, onSelectBend, simulation, rotationPreview, onHeatingTimeChange, activeField, onEditField, openChoice, openedChoice, drawingRef, isDrawingSticky, blankBar, editor, simulationBar, simulationSettingsButton, tools }) => {
    const { t } = useTranslation();
    const theme = useTheme();
    const containerRef = useRef(null);
    // null — блок чертежа ещё не измерен. Под другой размер чертёж не строится: масштаб и подписи зависят от
    // размера, и он мелькнул бы сначала одним, потом другим
    const [containerSize, setContainerSize] = useState(null);

    const hasWidthField = simulation?.oneDimensional !== true;
    // Какие графики показывать — личная настройка пользователя (хранятся скрытые)
    const { user, saveSettings, settingsError } = useAuth();
    const hiddenCharts = user?.settings?.hiddenCharts ?? NO_CHARTS;
    const toggleChart = (key) => saveSettings({
        hiddenCharts: hiddenCharts.includes(key) ? hiddenCharts.filter((k) => k !== key) : [...hiddenCharts, key]
    });

    const validationError = useMemo(() => validateProfile(t, profile), [t, profile]);
    const view = profile?.view;

    const kFactor = profile?.machine?.kFactor ?? 0;
    const profileThickness = Number(profile?.thickness);

    useLayoutEffect(() => {
        const node = containerRef.current;
        if (!node) return undefined;
        const resize = ({ width, height }) => {
            if (!width || !height) return;
            setContainerSize((prev) => (
                prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1 ? prev : { width, height }
            ));
        };
        resize(node.getBoundingClientRect()); // сразу, до первого показа на экране
        let frame = 0;
        const observer = new ResizeObserver((entries) => {
            const rect = entries?.[0]?.contentRect;
            if (!rect) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => resize(rect));
        });
        observer.observe(node);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, []);

    // Параметры теплового расчёта. Пока значения те же, объект тот же — и расчёт не запускается заново: ни от правки
    // полок и углов, ни от повторного ввода того же числа, ни от перезагрузки справочника.
    // Станок — с параметрами профилей коробов из справочника
    const { boxProfiles } = useCatalog({ autoload: false });
    const lastPhysicsRef = useRef(null);
    const physicsProfile = useMemo(() => {
        const next = physicsProfileOf({
            thickness: profile?.thickness,
            material: profile?.material,
            machine: resolveMachine(profile?.machine, boxProfiles),
            simulation: profile?.simulation
        });
        if (next && lastPhysicsRef.current?.key !== next.key) lastPhysicsRef.current = next;
        return next && lastPhysicsRef.current;
    }, [profile?.thickness, profile?.material, profile?.machine, boxProfiles, profile?.simulation]);

    const thicknessError = Number(profile?.thickness) > 0 ? null : t("validation.thickness");
    // просмотр при фазе экстремума ("pmin" | "pmax") с временем нагрева основного расчёта; null — основной
    // расчёт (средняя температура ТЭНов).
    // Сбрасывается при изменении параметров
    const [phaseView, setPhaseView] = useState(null);
    useEffect(() => { setPhaseView(null); }, [physicsProfile]);
    const [lastRange, setLastRange] = useState(null);
    const viewPoint = phaseView && lastRange ? PHASE_VIEWS.find((v) => v.key === phaseView)?.pick(lastRange) : null;
    // null — средняя температура ТЭНов (основной расчёт)
    const viewPhase = viewPoint ? viewPoint.phase : null;
    const viewTime = lastRange?.heatingTimeS;
    const phaseOverride = useMemo(
        () => (viewPhase != null && viewTime > 0 ? { phase: viewPhase, heatingTimeS: viewTime } : null),
        [viewPhase, viewTime]
    );
    const { result2D, mainResult, isCalculating, progress, phaseRange } = useHeatingSimulation(physicsProfile, thicknessError, phaseOverride);
    useEffect(() => { setLastRange(phaseRange?.status === "done" ? phaseRange.range : null); }, [phaseRange]);
    const shownPhase = phaseOverride ? phaseOverride.phase : null;
    // худшая фаза: пиковая температура поверхности выше температуры разложения материала
    const phasePeakMax = phaseRange?.status === "done" ? phaseRange.range?.peakSurface?.max : null;
    const decompositionC = profile?.material?.decompositionTemp;
    const phaseOverheat = phasePeakMax && Number.isFinite(Number(decompositionC)) && phasePeakMax.value > Number(decompositionC) ? phasePeakMax : null;

    const themeColors = useMemo(() => extractThemeColors(theme.palette), [theme.palette]);
    const layerColors = useMemo(() => getLayerColors(themeColors), [themeColors]);

    const colors = useMemo(() => ({
        active: { line: themeColors.textPrimary, fill: alpha(themeColors.textPrimary, 0.1), annotation: alpha(themeColors.textPrimary, 0.75) },
        ghost: { line: themeColors.textDisabled, fill: alpha(themeColors.textDisabled, 0.02), annotation: alpha(themeColors.textDisabled, 0.4) },
        blue: { line: themeColors.primaryMain, fill: alpha(themeColors.primaryMain, 0.08), annotation: themeColors.primaryMain }
    }), [themeColors]);

    const svgData = useMemo(() => {
        if (!profile || validationError || !containerSize) return null;
        return prepareSvgLayers(profile, view, containerSize, geometry);
    }, [profile, validationError, view, containerSize, geometry]);

    const grid = useDrawingGrid(svgData, containerSize);

    const committedRotation = Number(view?.rotation ?? 0);
    const visualRotation = Number(rotationPreview ?? committedRotation) - committedRotation;
    const rotationCenter = useMemo(() => {
        const v = svgData?.viewBox?.split(/\s+/).map(Number);
        return v?.length === 4 ? { x: v[0] + v[2] / 2, y: v[1] + v[3] / 2 } : { x: 0, y: 0 };
    }, [svgData?.viewBox]);

    // --- Графики ---
    const rawData = result2D?.geometryData;
    // основной расчёт (средняя температура ТЭНов): его значения видны и когда графики показывают другую фазу
    const meanResult = useMemo(() => (mainResult && isNum(mainResult.heatingTimeSeconds) ? {
        timeS: mainResult.heatingTimeSeconds,
        peakC: mainResult.heatingPeakTemperature?.valueC,
        side: mainResult.heatingPeakTemperature?.side,
        targetC: mainResult.targetValueC
    } : null), [mainResult]);
    const heatTimeSec = Number(result2D?.heatingTimeSeconds || 0);

    const baseYAxis = useMemo(() => createTemperatureYAxis(profile?.material, themeColors), [profile?.material, themeColors]);

    // Общая шкала температур «по времени» и «по ширине»
    const errorBoundC = result2D?.technicalMetrics?.accuracy?.errorBoundC;
    const processYAxis = useMemo(
        () => processTemperatureAxis(rawData, baseYAxis, errorBoundC),
        [rawData, baseYAxis, errorBoundC]
    );

    const timeDynamicsChart = useMemo(
        () => buildTimeDynamicsChart(rawData, heatTimeSec, processYAxis, themeColors, layerColors, t),
        [rawData, heatTimeSec, processYAxis, themeColors, layerColors, t]
    );

    const heaterDynamicsChart = useMemo(
        () => buildHeaterDynamicsChart(rawData, themeColors, layerColors, profile?.machine?.name, shownPhase, t),
        [rawData, themeColors, layerColors, profile?.machine?.name, shownPhase, t]
    );

    const spatialCharts = useMemo(
        () => buildSpatialCharts(rawData, baseYAxis, processYAxis, kFactor, themeColors, layerColors, t),
        [rawData, baseYAxis, processYAxis, kFactor, themeColors, layerColors, t]
    );

    // --- Показатели ---
    // Гибочная зона: вся толщина ≥ нижней температуры формования (после паузы)
    const plasticZoneWidth = useMemo(() => calculatePlasticZoneWidth(spatialCharts?.bendZoneHalfWidth), [spatialCharts?.bendZoneHalfWidth]);
    // Требуемая ширина для выбранного гиба (или самого крутого гиба профиля),
    // радиус — радиус инструмента машины
    const governingBend = useMemo(
        () => findGoverningBend(profile?.bends, view?.bendIndex ?? -1),
        [profile?.bends, view?.bendIndex]
    );
    const toolRadius = Number(profile?.machine?.rTool ?? profile?.rTool);
    const requiredZoneWidth = useMemo(
        () => (governingBend ? calculateRequiredZoneWidth(governingBend.angle, toolRadius, profileThickness, kFactor) : null),
        [governingBend, toolRadius, profileThickness, kFactor]
    );
    // Зона уже требуемой — сколько толщины всё же готово к гибке на её краю (наименьшая доля в пределах
    // требуемой зоны). Почти вся толщина — жёлтым (гибка возможна, но на краю с напряжениями), мало — красным
    const formingFraction = useMemo(
        () => (Number.isFinite(requiredZoneWidth) ? formingFractionWithin(rawData?.formingFractionY, requiredZoneWidth / 2) : null),
        [rawData?.formingFractionY, requiredZoneWidth]
    );
    const zoneShort = Number.isFinite(requiredZoneWidth) && !(Number.isFinite(plasticZoneWidth) && plasticZoneWidth >= requiredZoneWidth);
    // в 1D-модели ширины нет — и зоны, и её оценки тоже
    const zoneTone = rawData && hasWidthField && Number.isFinite(requiredZoneWidth)
        ? (!zoneShort || formingFraction >= ENOUGH_THICKNESS ? "success" : (formingFraction >= NEARLY_FULL_THICKNESS ? "warning" : "error"))
        : undefined;
    const zoneColor = zoneTone && theme.palette[zoneTone].main;

    // График по ширине: фактическая гибочная зона против требуемой
    const widthChart = useMemo(
        () => spatialCharts?.horizontalWidth && withBendZoneOverlay(spatialCharts.horizontalWidth, {
            halfWidth: spatialCharts.bendZoneHalfWidth,
            requiredWidth: requiredZoneWidth,
            requiredColor: zoneColor,
            colors: themeColors,
            t
        }),
        [spatialCharts, requiredZoneWidth, zoneColor, themeColors, t]
    );

    // Сечение: границы зоны деформации
    const contoursChart = useMemo(
        () => spatialCharts?.contours2D && withDeformationZoneOverlay(spatialCharts.contours2D, {
            width: requiredZoneWidth,
            bendNumber: governingBend && (profile?.bends?.length ?? 0) > 1 ? governingBend.index + 1 : undefined,
            colors: themeColors,
            t
        }),
        [spatialCharts, requiredZoneWidth, governingBend, profile?.bends?.length, themeColors, t]
    );

    const status = result2D?.status;
    const heatingDeltaT = rawData?.heatingDeltaT;
    const pauseDeltaT = rawData?.pauseDeltaT;
    const shownTimeS = isNum(meanResult?.timeS) ? meanResult.timeS
        : (result2D?.viewPhase === null && isNum(result2D?.heatingTimeSeconds) ? result2D.heatingTimeSeconds : null);
    useEffect(() => { onHeatingTimeChange(shownTimeS); }, [onHeatingTimeChange, shownTimeS]);
    const zoneMargin = Number.isFinite(plasticZoneWidth) && Number.isFinite(requiredZoneWidth) ? plasticZoneWidth - requiredZoneWidth : null;

    const chartData = {
        slice: spatialCharts?.verticalSlice,
        contours: contoursChart,
        heaters: heaterDynamicsChart,
        time: timeDynamicsChart,
        width: widthChart
    };
    const charts = CHARTS
        .filter((c) => !hiddenCharts.includes(c.key) && (hasWidthField || !c.needs2D) && chartData[c.key])
        .map((c) => ({ ...c, chart: chartData[c.key] }));

    return (
        <Box className="bend-preview" sx={{ width: "100%", display: "flex", flexDirection: "column", minHeight: 0, pb: 1.5 }}>
            <PartHeader
                partName={profile?.name}
                materialName={profile?.material?.name}
                machine={profile?.machine}
                isCalculating={isCalculating}
                progress={progress}
                status={status}
                onEditField={onEditField}
                openChoice={openChoice}
                openedChoice={openedChoice}
            />

            {/* Чертёж на фоне масштабной сетки, под ним — размер заготовки; на узком экране там же раскрывается ввод.
                Пока он открыт, чертёж стоит вверху экрана, а поля листаются под ним. Если экран в ширину больше, чем
                в высоту (телефон боком, открыта клавиатура), места на это нет */}
            <Box ref={drawingRef} sx={isDrawingSticky ? { "& input": { scrollMarginBottom: "8px", [PORTRAIT]: { scrollMarginTop: `calc(${DRAWING_HEIGHT} + 56px)` } } } : undefined}>
                <Box sx={isDrawingSticky ? { [PORTRAIT]: { position: "sticky", top: 0, zIndex: 2, bgcolor: "background.paper" } } : undefined}>
                    <Box
                        ref={containerRef}
                        className="bend-preview-drawing"
                        onClick={(e) => {
                            const field = pressedField(e.currentTarget, e);
                            if (field) onEditField(field);
                        }}
                        sx={{
                            height: DRAWING_HEIGHT,
                            width: "100%",
                            minWidth: 0,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            position: "relative"
                        }}
                    >
                        {validationError ? (
                            <Box sx={{ maxWidth: 420, px: 2 }}>
                                <Notice type="warn">{validationError}</Notice>
                            </Box>
                        ) : (
                            svgData && (
                                <svg className="bend-preview-svg" viewBox={svgData.viewBox} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ overflow: "visible" }}>
                                    <DrawingGrid grid={grid} color={theme.palette.text.primary} labelColor={theme.palette.text.secondary} haloColor={theme.palette.background.paper} />
                                    <g transform={visualRotation ? `rotate(${visualRotation},${rotationCenter.x},${rotationCenter.y})` : undefined}>
                                        <BendProfileRender data={svgData.activeData} strokeColor={colors.active.line} fillColor={colors.active.fill} annotationColor={colors.active.annotation} haloColor={theme.palette.background.paper} activeField={activeField} activeColor={theme.palette.primary.main} />
                                        <BendProfileRender data={svgData.ghostData} strokeColor={colors.ghost.line} fillColor={colors.ghost.fill} annotationColor={colors.ghost.annotation} haloColor={theme.palette.background.paper} activeField={activeField} activeColor={theme.palette.primary.main} isGhost />
                                        <BendProfileRender data={svgData.blueData} strokeColor={colors.blue.line} fillColor={colors.blue.fill} annotationColor={colors.blue.annotation} haloColor={theme.palette.background.paper} activeField={activeField} />
                                    </g>
                                </svg>
                            )
                        )}
                    </Box>
                    {blankBar}
                </Box>
                {editor}
            </Box>

            <Box className="bend-preview-bottom" sx={{ display: "flex", flexDirection: "column", width: "100%", borderTop: "1px solid", borderColor: "divider" }}>
                {/* Порядок: гибы и настройка станка → нагрев (от чего зависит,
                    главный результат, предупреждения) → графики → детали решения →
                    оптимизатор и методика */}
                {bendSetups?.length > 0 && !validationError && (
                    <>
                        <BendSetupBar rows={bendSetups} onSelect={onSelectBend} />
                        <BendSetupPrint rows={bendSetups} />
                    </>
                )}

                <Box>
                    <SectionHeader title={t("heating.title")} action={simulationSettingsButton} />
                    {/* Зона: «need» — нужная ширина по самому требовательному гибу (при нескольких — его номер)
                        и запас; полностью — в подсказке */}
                    <StatPanel>
                        {simulationBar}
                        <Stat
                            label={t("heating.time")}
                            value={isNum(shownTimeS) ? formatDuration(shownTimeS) : null}
                            sub={isNum(heatingDeltaT) ? <>{"ΔT = "}<SubNum>{formatNumber(heatingDeltaT, 1)} °C</SubNum></> : undefined}
                            tone={status?.type === "error" ? "error" : undefined}
                            hero
                        />
                        <Stat label={t("heating.deltaAfterPause")} value={fixed(pauseDeltaT, 1)} unit="°C" emphasis />
                        <Stat
                            label={t("heating.zone")}
                            value={rawData && hasWidthField ? (Number.isFinite(plasticZoneWidth) ? fixed(plasticZoneWidth, 1) : formatNumber(0, 1)) : null}
                            unit="mm"
                            badge={zoneTone && <Chip tone={zoneTone}>{t(ZONE_VERDICT[zoneTone])}</Chip>}
                            emphasis
                            sub={rawData && !hasWidthField ? t("heating.needs2D") : rawData && Number.isFinite(requiredZoneWidth) ? (
                                <>
                                    {t("heating.need")} <SubNum>{fixed(requiredZoneWidth, 1)}</SubNum>
                                    {governingBend && (profile?.bends?.length ?? 0) > 1 && " " + t("heating.forBend", { n: governingBend.index + 1 })}
                                    {zoneTone !== "success" && Number.isFinite(formingFraction) && <> · <SubNum>{Math.floor(formingFraction * 100)}%</SubNum> {t("heating.ofThickness")}</>}
                                </>
                            ) : undefined}
                            subTitle={(hasWidthField && [
                                Number.isFinite(requiredZoneWidth) && t("heating.requiredWidth", { w: fixed(requiredZoneWidth, 1) }),
                                zoneMargin != null && t("heating.margin", { m: `${zoneMargin >= 0 ? "+" : "−"}${formatNumber(Math.abs(zoneMargin), 1)}` }),
                                zoneShort && Number.isFinite(formingFraction) && t("heating.edgeShare", { p: Math.floor(formingFraction * 100), temp: Math.round(spatialCharts?.bendZoneLevel) }),
                                Number.isFinite(spatialCharts?.bendZoneLevel) && t("heating.fullThickness", { temp: Math.round(spatialCharts.bendZoneLevel) }),
                                governingBend && t("heating.bendInfo", { n: governingBend.index + 1, angle: Math.round(180 - governingBend.angle), r: toolRadius })
                            ].filter(Boolean).join(" · ")) || undefined}
                        />
                        <HeatingSummary targetType={profile?.simulation?.target?.type} mean={meanResult} phaseRange={phaseRange} view={phaseView} onChange={setPhaseView}
                                        decompositionC={decompositionC}
                                        formingRangeC={[Number(profile?.material?.minFormingTemp), Number(profile?.material?.maxFormingTemp)]} />
                    </StatPanel>

                    {phaseOverheat && (
                        <Notice type="warn">
                            {t(Number.isFinite(phaseOverheat.time) ? "heating.overheatAt" : "heating.overheat", {
                                phase: formatDuration(phaseOverheat.phase),
                                side: t(phaseOverheat.side === "top" ? "heating.sideTop" : "heating.sideBottom"),
                                value: formatNumber(phaseOverheat.value, 1),
                                time: formatDuration(phaseOverheat.time),
                                limit: decompositionC
                            })}
                        </Notice>
                    )}
                    {status?.type && status.type !== "ok" && status.code && (
                        <Notice type={status.type}>{modelMessage(t, status)}</Notice>
                    )}
                    {(result2D?.warnings || []).map((w, i) => <Notice key={i} type="warn">{modelMessage(t, w)}</Notice>)}
                </Box>

                <Box className={charts.length ? undefined : "no-print"}>
                    <SectionHeader title={t("charts.title")} action={<ChartsMenu hidden={hiddenCharts} has2D={hasWidthField} onToggle={toggleChart} saveError={settingsError} />} />
                </Box>
                {charts.length > 0 && (
                        <Box sx={{ position: "relative", px: 1.5 }}>
                            {isCalculating && (
                                <LinearProgress
                                    className="no-print"
                                    variant="determinate"
                                    value={progress}
                                    aria-label={t("view.progress")}
                                    sx={{ position: "absolute", top: -6, left: 12, right: 12, height: 2, borderRadius: 1 }}
                                />
                            )}
                            <Box
                                sx={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 20rem), 1fr))",
                                    gap: 1.25,
                                    opacity: isCalculating && rawData ? 0.55 : 1,
                                    transition: "opacity 0.2s ease"
                                }}
                            >
                                {charts.map(({ key, title, chart }) => (
                                    <ChartCard key={key} title={t(title)}>
                                        <SvgLineChart chart={chart} maxHeight={CHART_HEIGHT} framed={false} />
                                    </ChartCard>
                                ))}
                            </Box>
                        </Box>
                )}

                <SolutionSection metrics={result2D?.technicalMetrics} thickness={profileThickness} />

                {charts.length === 0 && isCalculating && (
                    <Box sx={{ px: 1.5, pt: 1.5 }}>
                        <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", mb: 0.75 }}>
                            {t("view.running")}
                        </Typography>
                        <LinearProgress variant="determinate" value={progress} aria-label={t("view.progress")} sx={{ height: 3, borderRadius: 1 }} />
                    </Box>
                )}

                {tools}
            </Box>
        </Box>
    );
};

export default BendingPreview;
