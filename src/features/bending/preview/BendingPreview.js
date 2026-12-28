import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Button, ButtonBase, Checkbox, IconButton, LinearProgress, ListItemText, Menu, MenuItem, Typography, useTheme } from "@mui/material";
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
import { formatTime } from "../ui/formatters";
import { calculateMass, calculatePlasticZoneWidth, calculateRequiredZoneWidth, findGoverningBend, formingFractionWithin } from "../simulation/bendingMetrics";
import { useAuth } from "../../../shared/auth/AuthProvider";
import { useHeatingSimulation } from "../simulation/useHeatingSimulation";
import { resolveMachine, useCatalog } from "../data/catalog";
import { ChartCard, NUMERIC_SX, SectionHeader, TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { FORMING_CENTER_TARGET, HEATING_TIME_SENSITIVITY_WARNING_S_PER_K } from "../simulation/heating2DModel";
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
    { key: "slice", title: "Temperature through thickness" },
    { key: "contours", title: "Cross-section isotherms", needs2D: true },
    { key: "heaters", title: "Heater temperatures" },
    { key: "time", title: "Temperature vs. time" },
    { key: "width", title: "Temperature across width", needs2D: true }
];
const NO_CHARTS = [];

// Меню «Charts»: какие графики показывать; не закрывается после каждой галочки
const ChartsMenu = ({ hidden, has2D, onToggle, saveError }) => {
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
                Charts {shown}/{available.length}
            </Button>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
                  anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
                {CHARTS.map((c) => {
                    const unavailable = c.needs2D && !has2D;
                    const checked = !unavailable && !hidden.includes(c.key);
                    return (
                        <MenuItem key={c.key} dense role="menuitemcheckbox" aria-checked={checked} disabled={unavailable} onClick={() => onToggle(c.key)}>
                            <Checkbox size="small" checked={checked} tabIndex={-1} disableRipple sx={{ p: 0.5, mr: 0.5 }} />
                            <ListItemText primary={c.title} secondary={unavailable ? "needs the 2D model" : undefined} />
                        </MenuItem>
                    );
                })}
                {saveError && (
                    <Typography component="li" sx={{ px: 2, py: 0.75, fontSize: "0.75rem", color: "warning.main", maxWidth: 260 }}>
                        Not saved to your account — applies until the page is reloaded.
                    </Typography>
                )}
            </Menu>
        </Box>
    );
};

// Одна оценка зоны — у показателя и у требуемой ширины на графике
const ZONE_VERDICT = { success: "OK", warning: "At the limit", error: "Too narrow" };

const CHART_HEIGHT = 200;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fixed = (v, digits) => (isNum(v) ? v.toFixed(digits) : null);


// --- Шапка: деталь, материал, толщина и состояние расчёта ---------------------

const StatusBadge = ({ isCalculating, progress, status, compact }) => {
    const tone = isCalculating ? "info" : status?.type === "error" ? "error" : status?.type === "warn" ? "warning" : "success";
    const text = isCalculating ? `${compact ? "" : "Calculating "}${progress}%` : status?.type === "error" ? "Error" : status?.type === "warn" ? "Warning" : status ? "Ready" : "—";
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

const HeaderItem = ({ label, value, onClick }) => (
    <Typography noWrap onClick={onClick} sx={{ fontSize: "0.8rem", color: "text.secondary", cursor: onClick && "pointer" }}>
        {label}{" "}
        <Box component="span" sx={{ color: "text.primary", fontWeight: 600 }}>{value}</Box>
    </Typography>
);

// compact (узкий экран) — две строки, высота не меняется во время расчёта: имя, материал и состояние (длинное обрезается); размеры и масса
const PartHeader = React.memo(({ partName, materialName, thickness, width, mass, bendRadius, isCalculating, progress, status, compact, onEditField, onEditMaterial, onEditMachine }) => (
    <Box
        className="bend-preview-header"
        sx={{
            px: 1.5,
            py: 0.75,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: compact && "space-between",
            columnGap: compact ? 1 : 2,
            rowGap: 0.5,
            alignItems: "center",
            borderBottom: "1px solid",
            borderColor: "divider",
            flexShrink: 0
        }}
    >
        <Box sx={compact ? { display: "flex", alignItems: "center", gap: 1.5, width: "100%", minWidth: 0 } : { display: "contents" }}>
            <Typography noWrap onClick={() => onEditField("name")} sx={{ fontSize: "0.95rem", fontWeight: 700, mr: compact ? 0 : 0.5, cursor: "pointer" }}>{partName || "Untitled part"}</Typography>
            <HeaderItem label={compact ? "" : "Material"} value={materialName || "—"} onClick={onEditMaterial} />
            <Box sx={{ ml: "auto", order: 1, flexShrink: 0 }}>
                <StatusBadge isCalculating={isCalculating} progress={progress} status={status} compact={compact} />
            </Box>
        </Box>
        <HeaderItem label="t =" value={isNum(thickness) && thickness > 0 ? `${thickness} mm` : "—"} onClick={() => onEditField("thickness")} />
        {isNum(bendRadius) && <HeaderItem label="R =" value={`${bendRadius} mm`} onClick={onEditMachine} />}
        <HeaderItem label="b =" value={isNum(width) && width > 0 ? `${width} mm` : "—"} onClick={() => onEditField("width")} />
        {compact && <Box className="no-print"><HeaderItem label="m =" value={isNum(mass) ? `${mass.toFixed(3)} kg` : "—"} /></Box>}
    </Box>
));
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
    { key: "timeC", label: "time" },
    { key: "thicknessC", label: "thickness" },
    { key: "widthC", label: "width" },
    { key: "picardC", label: "iterations" }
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
const ErrorValue = ({ value, unit, digits, tolerance }) => {
    const within = isNum(tolerance) ? value <= tolerance : null;
    return (
        <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.75, flexWrap: "wrap" }}>
            <Typography sx={{ ...NUMERIC_SX, fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.15 }}>
                ±{value.toFixed(digits)}
                <Box component="span" sx={{ fontSize: "0.78rem", fontWeight: 400, color: "text.secondary", ml: 0.5 }}>{unit}</Box>
            </Typography>
            {within != null && (
                <Chip tone={within ? "success" : "warning"}>
                    {within ? "✓" : "▲"} {Math.round((100 * value) / tolerance)}% of {+tolerance.toFixed(3)} {unit.split(" ")[0]}
                </Chip>
            )}
        </Box>
    );
};

// Точность: ошибка температуры и из чего она складывается в самой нагруженной точке (сумма частей там равна
// оценке) — серой строкой в скобках; ошибка времени нагрева, если оно не задано; граница зоны — для справки
const AccuracyPanel = ({ accuracy }) => {
    const bound = accuracy?.errorBoundC;
    if (!isNum(bound)) return null;
    const b = accuracy.errorBoundBreakdown;
    const shown = ERROR_PARTS.map((p) => ({ ...p, value: b && isNum(b[p.key]) ? Math.abs(b[p.key]) : null })).filter((p) => p.value != null);
    const perK = accuracy.heatingTimePerKelvinS;

    return (
        <Box sx={{ minWidth: 0 }}>
            <PanelTitle>Accuracy</PanelTitle>
            <ErrorValue value={bound} unit="K" digits={3} tolerance={accuracy.errorTargetK} />
            {shown.length > 0 && (
                <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.25 }}>
                    ({shown.map((p, i) => (
                        <React.Fragment key={p.key}>
                            {i > 0 && ", "}
                            <Box component="span" sx={{ whiteSpace: "nowrap" }}>{`${p.label} ${p.value.toFixed(3)}`}</Box>
                        </React.Fragment>
                    ))})
                </Typography>
            )}
            {isNum(accuracy.heatingTimeErrorS) && (
                <Box sx={{ mt: 0.5 }}>
                    <ErrorValue value={accuracy.heatingTimeErrorS} unit="s of heating time" digits={2} tolerance={accuracy.heatingTimeToleranceS} />
                </Box>
            )}
            {isNum(accuracy.bendZoneBoundaryPosMm) && isNum(accuracy.bendingZoneBoundaryErrorMm) && (
                <Typography sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.25 }}>
                    bending zone boundary ±{accuracy.bendingZoneBoundaryErrorMm.toFixed(3)} mm
                </Typography>
            )}
            {isNum(perK) && perK > HEATING_TIME_SENSITIVITY_WARNING_S_PER_K && (
                <Box sx={{ mt: 0.5 }}>
                    <Chip tone="warning">▲ Near equilibrium: 1 K ≈ {Math.round(perK)} s of heating time</Chip>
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
                <Box component="span" sx={{ fontWeight: 400, fontSize: "0.75rem", color: "text.secondary" }}>{` ${unit}`}</Box>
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
const TARGET_LABELS = { [FORMING_CENTER_TARGET]: "Mean at bending", surfaceTemperature: "Surface at end" };
const HeatingSummary = ({ mean, phaseRange, view, onChange, decompositionC, formingRangeC, targetType }) => {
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
        { label: "Hot surface", fmt: (v) => `${v.toFixed(1)} °C`, mean: mean?.peakC, min: r?.peakSurface?.min, max: r?.peakSurface?.max, kMin: "pmin", kMax: "pmax", checkLimit: true },
        { label: TARGET_LABELS[targetType] ?? "Cold point", fmt: (v) => `${v.toFixed(1)} °C`, mean: mean?.targetC, min: r?.targetValue?.min, max: r?.targetValue?.max, kMin: "tmin", kMax: "tmax", checkUnder: true }
    ];
    const toneOf = (row, v) => (row.checkLimit && over(v) ? "error" : row.checkUnder && under(v) ? "warning" : undefined);
    const toneNote = (row, v) => (row.checkLimit && over(v) ? ` — above the decomposition temperature ${limit} °C`
        : row.checkUnder && under(v) ? (Number.isFinite(formMin) && v < formMin
            ? ` — below the minimum forming temperature ${formMin} °C: the sheet is underheated`
            : ` — above the maximum forming temperature ${formMax} °C`) : "");
    const meanTitle = "Main result: heaters at the mean regulator temperature, without oscillation — practically the average over all phases. Click to show its charts.";
    const extreme = (row, pt, k) => (pt
        ? <PhaseCell key={k} value={row.fmt(pt.value)} tone={toneOf(row, pt.value)}
                     selected={view === k} onClick={() => onChange(view === k ? null : k)}
                     title={`Heated ${formatTime(r.heatingTimeS)} at PID phase ${formatTime(pt.phase)}${pt.side ? `, ${pt.side} surface` : ""}${toneNote(row, pt.value)}. Click to show all charts at this phase.`} />
        : <span key={k} />);
    const pct = status === "running" && phaseRange.total ? Math.min(100, (100 * (phaseRange.done || 0)) / phaseRange.total) : 0;
    return (
        // на очень узком экране — прокрутка по горизонтали вместо обрезки
        <Box sx={(theme) => ({ gridColumn: "1 / -1", minWidth: 0, overflowX: "auto", pt: 1, borderTop: "1px solid", borderColor: theme.palette.divider })}
             title={r ? `PID phase range over the whole regulator cycle (${formatTime(r.period)}): ${r.runs} 2D simulations${r.runs1D ? ` + ${r.runs1D} through-thickness (1D) to locate the phases` : ""}` : undefined}>
            <Box sx={{
                display: "grid", columnGap: { xs: 0.25, sm: 0.5 }, rowGap: 0.5, alignItems: "center", justifyContent: "start", minWidth: 0,
                // на телефоне столбцы сжимаются до ширины значения (≈ 4.1rem), промежутки — меньше: вся таблица ≈ 270 px
                gridTemplateColumns: showPhase
                    ? { xs: "auto minmax(4.1rem, 9rem) 0 minmax(4.1rem, 8rem) 0.6rem minmax(4.1rem, 8rem)", sm: "auto 9rem 1.5rem 8rem 1.25rem 8rem" }
                    : { xs: "auto minmax(4.1rem, 9rem)", sm: "auto 9rem" }
            }}>
                <span />
                {caption("Mean heaters", { px: { xs: 0.5, sm: 1 } }, true)}
                {showPhase && <>
                    <span />
                    {caption("By PID phase, same heating time: min – max", { gridColumn: "span 3", px: { xs: 0.5, sm: 1 } }, true)}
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

// Настройка станка. На экране — кнопки гибов с углом, как на чертеже, и настройка выбранного: гибы делают по
// одному. Нажатие открывает вид гиба на чертеже; повторное — другой конец у упора, затем закрыть.
// На бумаге — таблица всех гибов. stopLeg — какой конец детали стоит у упора
const SETUP_COLUMNS = [
    { key: "stopPosition", label: "Stop position", unit: "mm", digits: 2, hero: true },
    { key: "barLowering", label: "Bar lowering", unit: "mm", digits: 2 },
    { key: "bendAngle", label: "Bend angle", unit: "°", digits: 1 }
];
const BendSetupBar = ({ rows, onSelect }) => {
    const selected = rows.find((r) => r.selected);
    return (
        <Box className="no-print" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 3, rowGap: 0.75, px: { xs: 0.75, sm: 1.5 }, pt: 1 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                {rows.map((r) => (
                    <ButtonBase
                        key={r.index}
                        aria-pressed={r.selected}
                        onClick={() => onSelect(r.index)}
                        title={r.selected ? "Click: other end at the stop, then close the bend view" : `Show bend ${r.index + 1} on the drawing and its machine setup`}
                        sx={(theme) => ({
                            ...NUMERIC_SX, fontSize: "0.85rem", gap: 0.75, px: 1.25, minHeight: 32, [TOUCH]: { minHeight: TOUCH_SIZE },
                            borderRadius: 1, border: "1px solid", borderColor: r.selected ? "primary.main" : "divider",
                            color: r.selected ? "primary.main" : "text.primary",
                            bgcolor: r.selected ? alpha(theme.palette.primary.main, 0.1) : "transparent",
                            "&:hover": { borderColor: "primary.main" }
                        })}
                    >
                        <b>B{r.index + 1}</b>{r.angle}°
                    </ButtonBase>
                ))}
            </Box>
            {selected && (
                <Box sx={{ display: "flex", columnGap: { xs: 1.75, sm: 3 } }}>
                    {[
                        ...SETUP_COLUMNS.map((c) => ({ ...c, value: fixed(selected.params?.[c.key], c.digits) })),
                        { key: "stopLeg", label: "At the stop", value: `L${selected.stopLeg} end` }
                    ].map((c) => (
                        <Box key={c.key}>
                            <Typography noWrap sx={{ fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 }}>{c.label}</Typography>
                            <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.9rem", fontWeight: c.hero ? 700 : 400, lineHeight: 1.3 }}>
                                {c.value ?? "—"}{c.value && c.unit && (c.unit === "°" ? "°" : <Box component="span" sx={{ fontSize: "0.75rem", color: "text.secondary" }}> {c.unit}</Box>)}
                            </Typography>
                        </Box>
                    ))}
                </Box>
            )}
        </Box>
    );
};
const BendSetupTable = ({ rows }) => (
    <Box
        component="table"
        sx={(theme) => ({
            mx: 1.5, width: `calc(100% - ${theme.spacing(3)})`,
            borderCollapse: "separate", borderSpacing: 0, border: "1px solid", borderColor: "divider", borderRadius: 1,
            "& th, & td": { px: 1.25, py: 0.6, textAlign: "right", whiteSpace: "nowrap" },
            "& th": { fontSize: "0.75rem", fontWeight: 400, color: "text.secondary", lineHeight: 1.3 },
            "& td": { ...NUMERIC_SX, fontSize: "0.85rem", borderTop: "1px solid", borderColor: "divider" },
            "& th:first-of-type, & td:first-of-type": { textAlign: "left" }
        })}
    >
        <thead>
            <tr>
                <th>Bend</th>
                {SETUP_COLUMNS.map((c) => <th key={c.key}>{c.label}, {c.unit}</th>)}
                <th>At the stop</th>
            </tr>
        </thead>
        <tbody>
            {rows.map((r) => (
                <tr key={r.index}>
                    <td><b>B{r.index + 1}</b> {r.angle}°</td>
                    {SETUP_COLUMNS.map((c) => (
                        <Box component="td" key={c.key} sx={{ fontWeight: c.hero ? 700 : 400 }}>{fixed(r.params?.[c.key], c.digits) ?? "—"}</Box>
                    ))}
                    <td>L{r.stopLeg} end</td>
                </tr>
            ))}
        </tbody>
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
            <PanelTitle>Solver</PanelTitle>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", columnGap: 1.5, rowGap: 0.75 }}>
                <Stat label={split ? "Mesh (heat→pause)" : "Mesh"} value={meshValue} />
                <Stat label="Time steps" value={isNum(steps) ? String(steps) : null} note={rejected > 0 ? `${rejected} rej.` : undefined} />
                <Stat
                    label="Iterations"
                    value={isNum(picard) ? String(picard) : null}
                    note={isNum(picard) && steps > 0 ? `${(picard / steps).toFixed(1)}/step` : undefined}
                />
                <Stat label="Workload" value={formatGrouped(cpuWorkloadUnits)} unit="ops" emphasis span={2} />
                <Stat label="Wall time" value={isNum(calculationTimeMs) ? calculationTimeMs.toFixed(0) : null} unit="ms" />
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
    const [open, setOpen] = useState(readSolutionOpen);
    const toggle = () => setOpen((v) => {
        try { window.localStorage.setItem(SOLUTION_OPEN_KEY, v ? "0" : "1"); } catch { /* недоступно */ }
        return !v;
    });
    if (!metrics) return null;
    const accuracy = metrics.accuracy;
    const summary = [
        isNum(accuracy?.errorBoundC) && `±${accuracy.errorBoundC.toFixed(3)} K`,
        isNum(accuracy?.heatingTimeErrorS) && `±${accuracy.heatingTimeErrorS.toFixed(2)} s`,
        isNum(metrics.calculationTimeMs) && `${metrics.calculationTimeMs.toFixed(0)} ms`
    ].filter(Boolean).join(" · ");
    const mode = accuracy?.accuracyMode && typeof accuracy.accuracyMode === "string"
        ? accuracy.accuracyMode.charAt(0).toUpperCase() + accuracy.accuracyMode.slice(1)
        : null;
    return (
        <Box className="no-print">
            <SectionHeader
                title="Solution"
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
                        <IconButton className="no-print" size="small" onClick={toggle} aria-label={open ? "Collapse solution details" : "Expand solution details"} aria-expanded={open} sx={{ p: 0.25 }}>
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

const BendingPreview = ({ profile, geometry, blankLength, bendSetups, onSelectBend, simulation, rotationPreview, onSummaryChange, activeField, onEditField, onEditMaterial, onEditMachine, drawingRef, isEditing, editBar, editor, tools }) => {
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

    const validationError = useMemo(() => validateProfile(profile), [profile]);
    const view = profile?.view;

    const kFactor = profile?.machine?.kFactor ?? 0;
    const profileWidth = Number(profile?.width);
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

    // Для теплового расчёта нужны только толщина, материал, станок и параметры симуляции:
    // правка полок и углов не перезапускает симуляцию
    // Станок — с параметрами профилей коробов из справочника. Справочник перезагружается при каждом
    // открытии окна справочника: пока параметры станка и профилей те же, объект станка тот же — расчёт
    // не запускается заново
    const { boxProfiles } = useCatalog({ autoload: false });
    const resolvedMachineRef = useRef({ key: null, machine: null });
    const machine = useMemo(() => {
        const resolved = resolveMachine(profile?.machine, boxProfiles);
        const key = JSON.stringify(resolved ?? null);
        if (resolvedMachineRef.current.key !== key) resolvedMachineRef.current = { key, machine: resolved };
        return resolvedMachineRef.current.machine;
    }, [profile?.machine, boxProfiles]);
    const physicsProfile = useMemo(() => {
        if (!(Number(profile?.thickness) > 0) || !profile?.material || !machine || !profile?.simulation) {
            return null;
        }
        return {
            thickness: Number(profile.thickness),
            material: profile.material,
            machine,
            simulation: profile.simulation
        };
    }, [profile?.thickness, profile?.material, machine, profile?.simulation]);

    const thicknessError = Number(profile?.thickness) > 0 ? null : "Thickness must be greater than 0 mm";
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
    const { result2D, isCalculating, progress, phaseRange } = useHeatingSimulation(physicsProfile, thicknessError, phaseOverride);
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
    // основной расчёт (средняя температура ТЭНов): его значения видны и когда графики показывают другую
    // фазу. Берётся только результат, посчитанный без колебаний (не прежний результат другой фазы)
    const [meanResult, setMeanResult] = useState(null);
    useEffect(() => { setMeanResult(null); }, [physicsProfile]);
    useEffect(() => {
        if (result2D && result2D.viewPhase === null && isNum(result2D.heatingTimeSeconds)) {
            setMeanResult({ timeS: result2D.heatingTimeSeconds, peakC: result2D.heatingPeakTemperature?.valueC, side: result2D.heatingPeakTemperature?.side, targetC: result2D.targetValueC });
        }
    }, [result2D]);
    const heatTimeSec = Number(result2D?.heatingTimeSeconds || 0);

    const baseYAxis = useMemo(() => createTemperatureYAxis(profile?.material, themeColors), [profile?.material, themeColors]);

    // Общая шкала температур «по времени» и «по ширине»
    const errorBoundC = result2D?.technicalMetrics?.accuracy?.errorBoundC;
    const processYAxis = useMemo(
        () => processTemperatureAxis(rawData, baseYAxis, errorBoundC),
        [rawData, baseYAxis, errorBoundC]
    );

    const timeDynamicsChart = useMemo(
        () => buildTimeDynamicsChart(rawData, heatTimeSec, processYAxis, themeColors, layerColors),
        [rawData, heatTimeSec, processYAxis, themeColors, layerColors]
    );

    const heaterDynamicsChart = useMemo(
        () => buildHeaterDynamicsChart(rawData, themeColors, layerColors, profile?.machine?.name, shownPhase),
        [rawData, themeColors, layerColors, profile?.machine?.name, shownPhase]
    );

    const spatialCharts = useMemo(
        () => buildSpatialCharts(rawData, baseYAxis, processYAxis, kFactor, themeColors, layerColors),
        [rawData, baseYAxis, processYAxis, kFactor, themeColors, layerColors]
    );

    // --- Показатели ---
    const mass = useMemo(
        () => calculateMass(blankLength, profileWidth, profileThickness, Number(profile?.material?.density)),
        [blankLength, profileWidth, profileThickness, profile?.material?.density]
    );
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
            colors: themeColors
        }),
        [spatialCharts, requiredZoneWidth, zoneColor, themeColors]
    );

    // Сечение: границы зоны деформации
    const contoursChart = useMemo(
        () => spatialCharts?.contours2D && withDeformationZoneOverlay(spatialCharts.contours2D, {
            width: requiredZoneWidth,
            label: governingBend && (profile?.bends?.length ?? 0) > 1 ? `Deformation zone B${governingBend.index + 1}` : "Deformation zone",
            colors: themeColors
        }),
        [spatialCharts, requiredZoneWidth, governingBend, profile?.bends?.length, themeColors]
    );

    const status = result2D?.status;
    const heatingDeltaT = rawData?.heatingDeltaT;
    const pauseDeltaT = rawData?.pauseDeltaT;
    const coolingSeconds = Number(result2D?.coolingTimeSeconds);
    const shownTimeS = isNum(meanResult?.timeS) ? meanResult.timeS
        : (result2D?.viewPhase === null && isNum(result2D?.heatingTimeSeconds) ? result2D.heatingTimeSeconds : null);
    // Краткий итог для строки ввода (телефон)
    useEffect(() => {
        onSummaryChange?.({ timeS: shownTimeS, isCalculating, progress, statusType: status?.type ?? null, pauseS: coolingSeconds });
    }, [onSummaryChange, shownTimeS, isCalculating, progress, status?.type, coolingSeconds]);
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
                thickness={profileThickness}
                width={profileWidth}
                mass={mass}
                compact={Boolean(editBar)}
                bendRadius={profile?.bends?.length ? toolRadius : null}
                isCalculating={isCalculating}
                progress={progress}
                status={status}
                onEditField={onEditField}
                onEditMaterial={onEditMaterial}
                onEditMachine={onEditMachine}
            />

            {/* Чертёж на фоне масштабной сетки; на узком экране под ним — ввод. Пока правят, чертёж стоит вверху
                экрана, а поля листаются под ним; на экране в ширину больше высоты (телефон боком, открыта
                клавиатура) места на это нет */}
            <Box ref={drawingRef} sx={isEditing ? { "& input": { scrollMarginBottom: "8px", [PORTRAIT]: { scrollMarginTop: `calc(${DRAWING_HEIGHT} + 56px)` } } } : undefined}>
                <Box sx={isEditing ? { [PORTRAIT]: { position: "sticky", top: 0, zIndex: 2, bgcolor: "background.paper" } } : undefined}>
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
                    {editBar}
                </Box>
                {editor}
            </Box>

            <Box className="bend-preview-bottom" sx={{ display: "flex", flexDirection: "column", width: "100%", borderTop: "1px solid", borderColor: "divider" }}>
                {/* Порядок: гибы и настройка станка → нагрев (главный результат и
                    предупреждения) → заготовка → графики → детали решения →
                    оптимизатор и методика */}
                {bendSetups?.length > 0 && !validationError && (
                    <>
                        <BendSetupBar rows={bendSetups} onSelect={onSelectBend} />
                        <Box className="print-only print-block">
                            <SectionHeader title="Bends · machine setup" />
                            <BendSetupTable rows={bendSetups} />
                        </Box>
                    </>
                )}

                <Box className="print-block">
                    <SectionHeader title="Heating" />
                    {/* Зона: «need» — нужная ширина по самому требовательному гибу (при нескольких — его номер)
                        и запас; полностью — в подсказке */}
                    <StatPanel>
                        {/* на узком экране время нагрева, пауза и длина заготовки — в строке ввода, ширина и масса — в шапке;
                            на бумаге — здесь */}
                        <Box className={editBar ? "print-only" : undefined} sx={{ minWidth: 0 }}>
                            <Stat
                                label="Heating time"
                                value={isNum(shownTimeS) ? formatTime(shownTimeS) : null}
                                sub={isNum(heatingDeltaT) ? <>ΔT = <SubNum>{heatingDeltaT.toFixed(1)} °C</SubNum></> : undefined}
                                tone={status?.type === "error" ? "error" : undefined}
                                hero
                            />
                        </Box>
                        <Box className={editBar ? "print-only" : undefined} sx={{ minWidth: 0 }}>
                            <Stat
                                label="Pause"
                                value={isNum(coolingSeconds) ? String(coolingSeconds) : null}
                                unit="s"
                                sub={isNum(pauseDeltaT) ? <>ΔT = <SubNum>{pauseDeltaT.toFixed(1)} °C</SubNum></> : undefined}
                            />
                        </Box>
                        {editBar && <>
                            <Box className="no-print" sx={{ minWidth: 0 }}><Stat label="ΔT after heating" value={fixed(heatingDeltaT, 1)} unit="°C" /></Box>
                            <Box className="no-print" sx={{ minWidth: 0 }}><Stat label="ΔT after pause" value={fixed(pauseDeltaT, 1)} unit="°C" /></Box>
                        </>}
                        <Stat
                            label="Bending zone"
                            value={rawData && hasWidthField ? (Number.isFinite(plasticZoneWidth) ? fixed(plasticZoneWidth, 1) : "0.0") : null}
                            unit="mm"
                            badge={zoneTone && <Chip tone={zoneTone}>{ZONE_VERDICT[zoneTone]}</Chip>}
                            emphasis
                            sub={rawData && !hasWidthField ? "needs the 2D model" : rawData && Number.isFinite(requiredZoneWidth) ? (
                                <>
                                    need <SubNum>{fixed(requiredZoneWidth, 1)}</SubNum>
                                    {governingBend && (profile?.bends?.length ?? 0) > 1 && ` for B${governingBend.index + 1}`}
                                    {zoneTone !== "success" && Number.isFinite(formingFraction) && <> · <SubNum>{Math.floor(formingFraction * 100)}%</SubNum> of thickness</>}
                                </>
                            ) : undefined}
                            subTitle={(hasWidthField && [
                                Number.isFinite(requiredZoneWidth) && `Required ${fixed(requiredZoneWidth, 1)} mm`,
                                zoneMargin != null && `margin ${zoneMargin >= 0 ? "+" : "−"}${Math.abs(zoneMargin).toFixed(1)} mm`,
                                zoneShort && Number.isFinite(formingFraction) && `at the edge of the required zone ${Math.floor(formingFraction * 100)}% of the thickness is ≥ ${Math.round(spatialCharts?.bendZoneLevel)} °C`,
                                Number.isFinite(spatialCharts?.bendZoneLevel) && `full thickness ≥ ${Math.round(spatialCharts.bendZoneLevel)} °C`,
                                governingBend && `bend ${governingBend.index + 1}: ${Math.round(180 - governingBend.angle)}°, r ${toolRadius} mm`
                            ].filter(Boolean).join(" · ")) || undefined}
                        />
                        <HeatingSummary targetType={profile?.simulation?.target?.type} mean={meanResult} phaseRange={phaseRange} view={phaseView} onChange={setPhaseView}
                                        decompositionC={decompositionC}
                                        formingRangeC={[Number(profile?.material?.minFormingTemp), Number(profile?.material?.maxFormingTemp)]} />
                    </StatPanel>

                    {phaseOverheat && (
                        <Notice type="warn">
                            At an unfavourable PID phase ({formatTime(phaseOverheat.phase)}) the {phaseOverheat.side} surface reaches {phaseOverheat.value.toFixed(1)} °C{Number.isFinite(phaseOverheat.time) ? ` at ${formatTime(phaseOverheat.time)} of heating` : ""} — above the decomposition temperature {decompositionC} °C.
                        </Notice>
                    )}
                    {status?.type && status.type !== "ok" && status.message && (
                        <Notice type={status.type}>{status.message}</Notice>
                    )}
                    {(result2D?.warnings || []).map((w) => <Notice key={w} type="warn">{w}</Notice>)}
                </Box>

                <Box className={editBar ? "print-block print-only" : "print-block"}>
                    <SectionHeader title="Blank" />
                    <StatPanel>
                        <Stat label="Blank length" value={fixed(blankLength, 2)} unit="mm" hero />
                        <Stat label="Width" value={isNum(profileWidth) && profileWidth > 0 ? String(profileWidth) : null} unit="mm" />
                        <Stat label="Mass" value={fixed(mass, 3)} unit="kg" />
                    </StatPanel>
                </Box>

                <Box className={charts.length ? undefined : "no-print"}>
                    <SectionHeader title="Thermal analysis" action={<ChartsMenu hidden={hiddenCharts} has2D={hasWidthField} onToggle={toggleChart} saveError={settingsError} />} />
                </Box>
                {charts.length > 0 && (
                        <Box sx={{ position: "relative", px: 1.5 }}>
                            {isCalculating && (
                                <LinearProgress
                                    className="no-print"
                                    variant="determinate"
                                    value={progress}
                                    aria-label="Simulation progress"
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
                                    <ChartCard key={key} title={title}>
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
                            2D simulation in progress…
                        </Typography>
                        <LinearProgress variant="determinate" value={progress} aria-label="Simulation progress" sx={{ height: 3, borderRadius: 1 }} />
                    </Box>
                )}

                {tools}
            </Box>
        </Box>
    );
};

export default BendingPreview;
