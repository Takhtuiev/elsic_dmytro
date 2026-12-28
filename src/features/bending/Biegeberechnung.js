import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
    Box,
    Button,
    ButtonBase,
    CircularProgress,
    IconButton,
    InputAdornment,
    Link,
    Menu,
    MenuItem,
    Paper,
    Tab,
    Tabs,
    TextField,
    Typography,
    useMediaQuery
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import EditIcon from "@mui/icons-material/EditOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import TuneIcon from "@mui/icons-material/Tune";
import InsightsIcon from "@mui/icons-material/Insights";
import MenuBookIcon from "@mui/icons-material/MenuBookOutlined";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import ProfileRow from "./editor/ProfileRow";
import PreviewToolbar from "./preview/PreviewToolbar";
import BendingPreview, { DRAWING_HEIGHT } from "./preview/BendingPreview";
import { SectionHeader, NUMERIC_SX, TOUCH } from "./ui/uiKit";
import { formatTime } from "./ui/formatters";
import {
    calculateBlankLength,
    calculateOuterLengthToEnd,
    calculateBendingMachineParams
} from "./geometry/Calculations";
import buildProfileGeometry from "./geometry/BuildProfileGeometry";
import { getShelfVector, getPreferredSide, calculateBendView } from "./geometry/profileViewMath";
import { setProfile } from "./bendingSlice";
import { openDialog, selectLastReturnedData, clearDialogDataReturned } from "../../app/store/dialogSlice";
import { fetchPart, fetchParts, loadCatalog, useCatalog } from "./data/catalog";
import PartBar from "./editor/PartBar";
import { validateProfile } from "./geometry/profileValidation";
import { BayesianLogDialog } from "./optimizer/BayesianLogDialog";
import { ACCURACY_MODES, FORMING_CENTER_TARGET } from "./simulation/heating2DModel";
import { changedConditions, createSimulation, retargetSimulation, savedSimulation } from "./simulation/simulationSettings";
import { useAuth } from "../../shared/auth/AuthProvider";
import useBottomSheet from "./ui/useBottomSheet";

const EDITOR_WIDTH = "23rem";
// Узкий экран: одна колонка — чертёж и результаты, ввод — в панели снизу (useBottomSheet)
const NARROW_QUERY = "(max-width: 52rem)";
const NARROW = `@media ${NARROW_QUERY}`;
// Панель не закрывает чертёж, пока для неё самой остаётся хотя бы половина видимого экрана,
// а в низком окне (телефон боком с клавиатурой) — пока видны её верхняя строка и одно поле
const VISIBLE = "var(--visible-height, 100dvh)";
const SHEET_MAX_HEIGHT = `max(calc(${VISIBLE} / 2), calc(${VISIBLE} - ${DRAWING_HEIGHT}), min(${VISIBLE}, 8rem))`;
const PAGE_GAP = 1.5;
const THICKNESS_PRESETS = [2, 3, 4, 5, 6, 8, 10];

// Цвет времени нагрева в нижней строке — по состоянию расчёта
const SUMMARY_COLOR = { error: "error.main", warn: "warning.main" };

// Новый расчёт: первый материал и первый станок справочника (порядок задаётся в базе)
// settings — сохранённые пользователем параметры симуляции
const createInitialState = (material, machine, settings) => ({
    name: "Detail-4301",
    // Деталь из базы, из которой открыт расчёт: { id, version }; null — ещё не сохранена
    part: null,

    material,
    machine,

    geometry: {
        thickness: 4,
        width: 430,
        shelves: [
            { length: 50, side: "right" },
            { length: 100, side: "right" },
            { length: 150, side: "left" }
        ],
        bends: [
            { angle: 90, direction: "right" },
            { angle: 135, direction: "left" }
        ]
    },

    simulation: createSimulation(material, settings),

    view: {
        rotation: 0,
        mirrored: false,
        bendIndex: -1,
        bendSide: "toEnd"
    }
});

const setByPath = (object, path, value) => {
    const result = Array.isArray(object) ? [...object] : { ...object };
    let current = result;
    for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        current[key] = Array.isArray(current[key]) ? [...current[key]] : { ...current[key] };
        current = current[key];
    }
    current[path[path.length - 1]] = value;
    return result;
};

// Геометрия профиля из состояния страницы (для расчётов вида)
const profileGeometryOf = (state) => buildProfileGeometry({
    ...state,
    ...state.geometry,
    rTool: state.machine?.rTool,
    kFactor: state.machine?.kFactor
});

const normalizeAngle = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const angleDistance = (a, b) => Math.abs(normalizeAngle(a - b));

// Пустая строка остаётся пустой (поле в процессе ввода), иначе — число
const toNumberOrEmpty = (value) => (value === "" ? "" : Number(value));

const hideSpinnersSx = {
    "& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button": { display: "none" },
    "& input[type=number]": { MozAppearance: "textfield" }
};

const UnitText = ({ children }) => (
    <Box component="span" sx={{ fontSize: "0.8rem", color: "text.secondary" }}>{children}</Box>
);

// Строка настройки: подпись слева, элемент справа (подписи одной ширины — элементы стоят столбцом)
const SetupRow = ({ label, hint, children }) => (
    <Box sx={{ display: "grid", gridTemplateColumns: "5.25rem minmax(0, 1fr)", alignItems: "center", columnGap: 1, minHeight: 34 }}>
        <Typography noWrap title={hint} sx={{ fontSize: "0.8rem", color: "text.secondary" }}>{label}</Typography>
        <Box sx={{ minWidth: 0 }}>{children}</Box>
    </Box>
);

// Выбор из справочника / открытие настроек: кнопка во всю ширину, текст слева, шеврон справа;
// detail — вторая строка мелко (например, ключевые параметры)
const PickerButton = ({ value, detail, onClick, icon }) => (
    <ButtonBase
        onClick={onClick}
        focusRipple
        sx={(theme) => ({
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1,
            py: 0.5,
            minHeight: 34,
            textAlign: "left",
            borderRadius: 1,
            border: "1px solid",
            borderColor: theme.palette.divider,
            transition: "border-color 0.15s, background-color 0.15s",
            "&:hover": { borderColor: theme.palette.text.secondary, bgcolor: theme.palette.action.hover },
            "&.Mui-focusVisible": { borderColor: theme.palette.primary.main }
        })}
    >
        {icon && <Box sx={{ display: "flex", color: "text.secondary", flexShrink: 0 }}>{icon}</Box>}
        <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography noWrap sx={{ fontSize: "0.85rem", fontWeight: 600, lineHeight: 1.3 }}>{value || "—"}</Typography>
            {detail && <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.3 }}>{detail}</Typography>}
        </Box>
        <ChevronRightIcon fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} />
    </ButtonBase>
);

// Числовое поле размера во всю ширину колонки: цифры справа моноширинным, единица серым;
// presets — стрелка с меню частых значений
const SizeField = ({ value, onChange, error, step, ariaLabel, presets }) => {
    const [menuAnchor, setMenuAnchor] = useState(null);
    const current = Number(value);
    return (
        <>
            <TextField
                size="small"
                type="number"
                value={value}
                error={error}
                onChange={(e) => onChange(e.target.value)}
                fullWidth
                sx={hideSpinnersSx}
                slotProps={{
                    htmlInput: { step, min: 0, inputMode: "decimal", "aria-label": ariaLabel, style: { ...NUMERIC_SX, padding: "6px 8px", textAlign: "right" } },
                    input: {
                        sx: { pr: 0.25 },
                        endAdornment: (
                            <InputAdornment position="end" sx={{ ml: 0.5 }}>
                                <UnitText>mm</UnitText>
                                {/* без меню стрелка невидима, но держит место: числа и единицы полей стоят столбцом */}
                                <IconButton
                                    size="small"
                                    aria-label={presets ? `${ariaLabel} presets` : undefined}
                                    onClick={(e) => setMenuAnchor(e.currentTarget)}
                                    sx={{ p: 0.1, ml: 0.25, color: "text.secondary", visibility: presets ? "visible" : "hidden", [TOUCH]: { p: 0.75, ml: 0 } }}
                                >
                                    <KeyboardArrowDownIcon fontSize="small" />
                                </IconButton>
                            </InputAdornment>
                        )
                    }
                }}
            />
            {presets && (
                <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
                    {presets.map((preset) => (
                        <MenuItem
                            key={preset}
                            dense
                            selected={current === preset}
                            onClick={() => {
                                onChange(String(preset));
                                setMenuAnchor(null);
                            }}
                            sx={{ ...NUMERIC_SX, justifyContent: "flex-end", minWidth: 96 }}
                        >
                            {preset} mm
                        </MenuItem>
                    ))}
                </Menu>
            )}
        </>
    );
};

// Краткое описание настроек симуляции для поля-селектора
const describeSimulation = (simulation) => {
    const target = simulation?.target;
    const targetText = target?.type === "time"
        ? `Heat ${target.value} s`
        : target?.type === "surfaceTemperature"
            ? `Surface ${target?.value} °C`
            : target?.type === FORMING_CENTER_TARGET
                ? `Mean ${target?.value} °C at bending`
                : `Min ${target?.value} °C`;
    const mode = typeof simulation?.accuracyMode === "string"
        ? simulation.accuracyMode.charAt(0).toUpperCase() + simulation.accuracyMode.slice(1)
        : "Custom";
    return {
        value: targetText,
        detail: `${simulation?.oneDimensional ? "1D · " : ""}pause ${simulation?.cooling?.timeSeconds ?? "—"} s · ${mode}`
    };
};

// Деталь при первом открытии страницы: последняя открытая или сохранённая в этом браузере, иначе первая
// из базы (по имени); нет деталей или база недоступна — пример по умолчанию
const LAST_PART_KEY = "bending.lastPartId";
const rememberLastPart = (id) => { try { if (id) window.localStorage.setItem(LAST_PART_KEY, id); } catch { /* недоступно */ } };
const lastPartId = () => { try { return window.localStorage.getItem(LAST_PART_KEY); } catch { return null; } };

// Главные цифры узкого экрана: видны и на странице внизу, и в панели ввода
const Summary = ({ summary, blankLength, sx }) => {
    const items = [
        { label: "Heating", value: Number.isFinite(summary?.timeS) ? formatTime(summary.timeS) : summary?.isCalculating ? `${summary.progress}%` : "—", color: SUMMARY_COLOR[summary?.statusType] },
        { label: "Blank", value: Number.isFinite(blankLength) ? `${blankLength.toFixed(1)} mm` : "—" }
    ];
    return (
        <Box sx={{ display: "flex", minWidth: 0, ...sx }}>
            {items.map(({ label, value, color }) => (
                <Box key={label} sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 }}>{label}</Typography>
                    <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.95rem", fontWeight: 700, lineHeight: 1.25, color: color ?? "text.primary" }}>{value}</Typography>
                </Box>
            ))}
        </Box>
    );
};

// Состояние расчёта из сохранённой детали: геометрия, материал (если он ещё есть в справочнике), вид
const stateFromPart = (part, materials, machine, settings) => {
    const material = (part.materialId && materials.find((m) => m.id === part.materialId)) || materials[0];
    const base = createInitialState(material, machine, settings);
    return {
        ...base,
        name: part.name,
        part: { id: part.id, version: part.version },
        geometry: {
            thickness: part.thickness,
            width: part.width,
            shelves: part.shelves.map((sh) => ({ ...sh })),
            bends: part.bends.map((b) => ({ ...b }))
        },
        view: { ...base.view, rotation: Number(part.rotation) || 0, mirrored: Boolean(part.mirrored) }
    };
};

// undefined — ещё загружается, null — детали нет
function useInitialPart(enabled) {
    const [part, setPart] = useState(undefined);
    useEffect(() => {
        if (!enabled) return undefined;
        let cancelled = false;
        (async () => {
            let found = null;
            const id = lastPartId();
            if (id) found = await fetchPart(id).catch(() => null);
            if (!found) found = (await fetchParts({ limit: 1 }).catch(() => null))?.parts?.[0] ?? null;
            if (!cancelled) setPart(found);
        })();
        return () => { cancelled = true; };
    }, [enabled]);
    return part;
}

// Страница расчёта: сначала справочники (материалы, станки) с сервера, затем рабочая область.
// Уже открытый расчёт (profile в store) показывается сразу
export default function Biegeberechnung() {
    const profile = useSelector((state) => state.bending.profile);
    const catalog = useCatalog();
    const settings = useAuth().user?.settings?.simulation;
    const defaults = catalog.status === "ready" && catalog.materials[0] && catalog.machines[0];
    const initialPart = useInitialPart(!profile && Boolean(defaults));

    if (profile) return <BendingWorkspace initialState={profile} />;
    if (defaults && initialPart !== undefined) {
        return (
            <BendingWorkspace initialState={initialPart
                ? stateFromPart(initialPart, catalog.materials, catalog.machines[0], settings)
                : createInitialState(catalog.materials[0], catalog.machines[0], settings)} />
        );
    }

    const failed = catalog.status === "error" || (catalog.status === "ready" && !defaults);
    return (
        <Box sx={{ minHeight: "50vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1.5, p: 3, textAlign: "center" }}>
            {failed ? (
                <>
                    <Typography sx={{ fontWeight: 600 }}>Material and machine libraries are not available</Typography>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", maxWidth: 420 }}>
                        {catalog.error?.message || "The library has no materials or machines yet."}
                    </Typography>
                    <Button variant="outlined" size="small" onClick={() => loadCatalog({ force: true }).catch(() => {})} sx={{ textTransform: "none" }}>
                        Try again
                    </Button>
                </>
            ) : (
                <>
                    <CircularProgress size={28} />
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>{defaults ? "Loading the part…" : "Loading materials and machines…"}</Typography>
                </>
            )}
        </Box>
    );
}

function BendingWorkspace({ initialState }) {
    const dispatch = useDispatch();
    const navigate = useNavigate();

    // Вид до выбора гиба — восстанавливается, когда вид гиба закрыт
    const savedView = useRef({ rotation: Number(initialState.view?.rotation) || 0, mirrored: Boolean(initialState.view?.mirrored) });

    const lastReturnedData = useSelector(selectLastReturnedData);

    const { user, saveSettings, settingsError } = useAuth();
    const savedSettings = user?.settings?.simulation;

    const [state, setState] = useState(initialState);
    const catalog = useCatalog({ autoload: false });

    // Материал или станок расчёта сохранили в справочнике (здесь или в другом окне) — взять новую версию
    useEffect(() => {
        const fresh = (list, current) => list.find((item) => item.id && item.id === current?.id && item.version !== current?.version);
        const material = fresh(catalog.materials, state.material);
        const machine = fresh(catalog.machines, state.machine);
        if (material || machine) {
            setState((prev) => ({
                ...prev,
                ...(material && { material, simulation: retargetSimulation(prev.simulation, prev.material, material) }),
                ...(machine && { machine })
            }));
        }
    }, [catalog.materials, catalog.machines, state.material, state.machine]);
    const [isLogOpen, setIsLogOpen] = useState(false);
    const [rotationPreview, setRotationPreview] = useState(null);
    const [verticalShelfIndex, setVerticalShelfIndex] = useState(null);

    useEffect(() => {
        dispatch(setProfile(state));
    }, [state, dispatch]);

    // Результат диалогов справочников
    // Результаты окон правки справочников (*-edit, *-new) — не здесь: их сохраняет окно справочника, которое
    // после закрытия окна правки монтируется заново (содержимое окна — в портале, на рендер позже),
    // поэтому чужой результат не сбрасывается
    useEffect(() => {
        if (!lastReturnedData) return;
        const { dialogType, data } = lastReturnedData;
        if (!["material", "machine", "simulation", "parts", "box"].includes(dialogType)) return;
        const value = data?.value;

        if (value !== undefined && ["material", "machine", "simulation"].includes(dialogType)) {
            setState((prev) => ({
                ...prev,
                [dialogType]: value,
                ...(dialogType === "material" && { simulation: retargetSimulation(prev.simulation, prev.material, value) })
            }));
        }
        // Параметры симуляции — личная настройка: в следующий раз расчёт начнётся с них
        if (value && dialogType === "simulation") saveSettings({ simulation: savedSimulation(value, savedSettings) });
        // Открыть сохранённую деталь: геометрия и материал (если он ещё есть в справочнике); вид — сначала
        if (dialogType === "parts" && value?.id) {
            rememberLastPart(value.id);
            const partMaterial = value.materialId ? catalog.materials.find((m) => m.id === value.materialId) : null;
            const orientation = { rotation: Number(value.rotation) || 0, mirrored: Boolean(value.mirrored) };
            savedView.current = orientation;
            setState((prev) => ({
                ...prev,
                name: value.name,
                part: { id: value.id, version: value.version },
                material: partMaterial || prev.material,
                ...(partMaterial && { simulation: retargetSimulation(prev.simulation, prev.material, partMaterial) }),
                geometry: {
                    thickness: value.thickness,
                    width: value.width,
                    shelves: value.shelves.map((s) => ({ ...s })),
                    bends: value.bends.map((b) => ({ ...b }))
                },
                view: { ...createInitialState().view, ...orientation }
            }));
            setVerticalShelfIndex(null);
        }
        dispatch(clearDialogDataReturned());
    }, [lastReturnedData, dispatch, catalog.materials, saveSettings, savedSettings]);

    const { material, machine, geometry, simulation, view } = state;
    const { thickness, width, shelves, bends } = geometry;
    const { rotation, mirrored, bendIndex, bendSide } = view;

    // Изменение геометрии. Читает вид из prev — без устаревших значений из замыкания.
    const updateGeometry = useCallback((changes) => {
        setState((prev) => {
            if (!changes.path) {
                return { ...prev, geometry: { ...prev.geometry, ...changes } };
            }

            const [collection, index, field] = changes.path;
            const nextGeometry = setByPath(prev.geometry, changes.path, changes.value);
            let nextView = prev.view;

            // Угол/направление гиба до выбранного вида меняют ориентацию — пересчитать вид
            const { bendIndex: selected, bendSide: side } = prev.view;
            const selectedShelfIndex = side === "fromStart" ? selected : selected + 1;
            if (
                selected >= 0 &&
                collection === "bends" &&
                (field === "angle" || field === "direction") &&
                index <= selectedShelfIndex
            ) {
                const built = profileGeometryOf({ ...prev, geometry: nextGeometry });
                nextView = {
                    ...prev.view,
                    ...calculateBendView(built, selected, side, prev.view.mirrored, prev.view.rotation)
                };
            }

            return { ...prev, geometry: nextGeometry, view: nextView };
        });
    }, []);

    const geometryProfile = useMemo(
        () => ({
            ...state,
            ...geometry,
            kFactor: machine?.kFactor,
            rTool: machine?.rTool
        }),
        [state, geometry, machine]
    );

    const builtGeometry = useMemo(() => buildProfileGeometry(geometryProfile), [geometryProfile]);

    // Выбор гиба: первый клик — вид гиба с предпочтительной стороны, второй — другая
    // сторона, третий — закрыть вид и вернуть сохранённый поворот
    const handleSelectBend = useCallback((index) => {
        setState((prev) => {
            const built = profileGeometryOf(prev);
            const preferredSide = getPreferredSide(prev.geometry.shelves, index);

            if (prev.view.bendIndex !== index) {
                if (prev.view.bendIndex < 0) {
                    savedView.current = { rotation: prev.view.rotation, mirrored: prev.view.mirrored };
                }
                return {
                    ...prev,
                    view: {
                        ...prev.view,
                        bendIndex: index,
                        bendSide: preferredSide,
                        ...calculateBendView(built, index, preferredSide, prev.view.mirrored, prev.view.rotation)
                    }
                };
            }

            if (prev.view.bendSide !== preferredSide) {
                return {
                    ...prev,
                    view: { ...prev.view, bendIndex: -1, bendSide: "toEnd", ...savedView.current }
                };
            }

            const nextSide = prev.view.bendSide === "fromStart" ? "toEnd" : "fromStart";
            return {
                ...prev,
                view: {
                    ...prev.view,
                    bendSide: nextSide,
                    ...calculateBendView(built, index, nextSide, prev.view.mirrored, prev.view.rotation)
                }
            };
        });
    }, []);

    // Полка вертикально; повторный клик — переворот на 180°
    const handleVerticalShelfChange = useCallback((index) => {
        setState((prev) => {
            const vector = getShelfVector(profileGeometryOf(prev), index);
            if (!vector) return prev;

            const dx = prev.view.mirrored ? -vector.x : vector.x;
            const rotation0 = ((-Math.PI / 2 - Math.atan2(vector.y, dx)) * 180) / Math.PI;
            const rotation180 = rotation0 + 180;
            const current = prev.view.rotation;
            const isVertical = angleDistance(current, rotation0) < 1 || angleDistance(current, rotation180) < 1;

            const next = isVertical
                ? (angleDistance(current, rotation0) < 1 ? rotation180 : rotation0)
                : (angleDistance(current, rotation0) <= angleDistance(current, rotation180) ? rotation0 : rotation180);

            return { ...prev, view: { ...prev.view, rotation: normalizeAngle(next) } };
        });
        setVerticalShelfIndex(index);
    }, []);

    const handleProfileRotationChange = useCallback((value) => setRotationPreview(Number(value)), []);

    const handleProfileRotationCommitted = useCallback((value) => {
        setState((prev) => ({ ...prev, view: { ...prev.view, rotation: Number(value) } }));
        setVerticalShelfIndex(null);
        setRotationPreview(null);
    }, []);

    const handleMirror = useCallback(() => {
        setState((prev) => ({
            ...prev,
            view: { ...prev.view, mirrored: !prev.view.mirrored, rotation: -prev.view.rotation }
        }));
    }, []);

    const addBend = useCallback(() => {
        setState((prev) => ({
            ...prev,
            geometry: {
                ...prev.geometry,
                shelves: [...prev.geometry.shelves, { length: 50, side: "right" }],
                bends: [...prev.geometry.bends, { angle: 90, direction: "right" }]
            }
        }));
    }, []);

    const removeBend = useCallback((index) => {
        setState((prev) => {
            const selected = prev.view.bendIndex;
            const nextView = selected === index
                ? { ...prev.view, bendIndex: -1, bendSide: "toEnd", ...savedView.current }
                : { ...prev.view, bendIndex: selected > index ? selected - 1 : selected };
            return {
                ...prev,
                geometry: {
                    ...prev.geometry,
                    bends: prev.geometry.bends.filter((_, i) => i !== index),
                    shelves: prev.geometry.shelves.filter((_, i) => i !== index + 1)
                },
                view: nextView
            };
        });
        setVerticalShelfIndex(null);
    }, []);

    // Настройка станка для каждого гиба: у выбранного — с открытой стороны, у остальных — с предпочтительной
    // (короткий конец у упора), как при открытии вида гиба
    const bendSetups = useMemo(
        () => bends.map((bend, index) => {
            const side = index === bendIndex ? bendSide : getPreferredSide(shelves, index);
            const lInput = Number(calculateOuterLengthToEnd(geometryProfile, index, side).toFixed(2));
            return {
                index,
                angle: bend.angle,
                selected: index === bendIndex,
                stopLeg: side === "fromStart" ? 1 : shelves.length,
                params: calculateBendingMachineParams({
                    alpha: Number(bend.angle), lInput, isInnerMode: false, t: Number(thickness), rTool: machine?.rTool
                })
            };
        }),
        [bends, shelves, geometryProfile, bendIndex, bendSide, thickness, machine]
    );

    // Узкий экран: панель ввода, открытая в ней часть и краткий итог нагрева
    const isNarrow = useMediaQuery(NARROW_QUERY, { noSsr: true });
    const { sheetRef, isOpen: isSheetOpen, open: openSheet, close: closeSheet, handleProps } = useBottomSheet();
    const [pane, setPane] = useState("profile");
    const [summary, setSummary] = useState(null);

    const openPane = useCallback((next) => {
        setPane(next);
        openSheet();
    }, [openSheet]);

    // Поле, в котором курсор, — его размер выделен на чертеже
    const [activeField, setActiveField] = useState(null);

    // Нажали размер на чертеже: курсор сразу в его поле, старое число выделено
    const editField = useCallback((field) => {
        // клавиатура на телефоне появляется, только если курсор поставлен сразу, в этом же нажатии
        if (isNarrow) flushSync(() => openPane("profile"));
        const input = sheetRef.current.querySelector(`[data-field="${field}"]`);
        if (!input) return;
        input.focus({ preventScroll: true });
        input.select();
        input.scrollIntoView({ block: "nearest" });
        // чертёж — в самый верх: под ним остаётся место для панели и клавиатуры
        if (isNarrow) document.querySelector(".bend-preview-drawing").scrollIntoView({ block: "start", behavior: "smooth" });
    }, [isNarrow, openPane, sheetRef]);

    const blankLength = useMemo(() => calculateBlankLength(geometryProfile), [geometryProfile]);

    // Детали: список сохранённых, новая из текущей, сохранение
    const savedPart = state.part?.id ? catalog.parts.find((p) => p.id === state.part.id) ?? null : null;
    const openPartsDialog = useCallback(() => {
        dispatch(openDialog({ id: "parts", dialogType: "parts", title: "Parts", data: { value: savedPart } }));
    }, [dispatch, savedPart]);
    // Новая деталь из текущей: та же геометрия и материал, новое имя, ещё не сохранена
    const startPartFromCurrent = useCallback((name) => {
        setState((prev) => ({ ...prev, name, part: null }));
    }, []);
    const handlePartSaved = useCallback((item) => {
        rememberLastPart(item.id);
        setState((prev) => ({ ...prev, name: item.name, part: { id: item.id, version: item.version } }));
    }, []);
    // Ориентация детали — общего вида: при открытом виде гиба он временный, берётся вид до него
    const partOrientation = useMemo(
        () => (view.bendIndex >= 0
            ? { rotation: savedView.current.rotation, mirrored: savedView.current.mirrored }
            : { rotation: view.rotation, mirrored: view.mirrored }),
        [view.bendIndex, view.rotation, view.mirrored]
    );
    const partInvalidReason = useMemo(() => {
        if (!(Number(geometry.width) > 0)) return "Part width must be greater than 0 mm";
        return validateProfile(geometry);
    }, [geometry]);

    const openMaterialDialog = useCallback(() => {
        dispatch(openDialog({ id: "material", dialogType: "material", title: "Material", data: { value: material } }));
    }, [dispatch, material]);

    const openMachineDialog = useCallback(() => {
        dispatch(openDialog({ id: "machine", dialogType: "machine", title: "Machine", data: { value: machine } }));
    }, [dispatch, machine]);

    const openSimulationDialog = useCallback(() => {
        dispatch(openDialog({
            id: "simulation",
            dialogType: "simulation",
            title: "Simulation parameters",
            data: { value: simulation, material, heatingTimeS: summary?.timeS }
        }));
    }, [dispatch, simulation, material, summary?.timeS]);

    const conditions = changedConditions(simulation);
    const thicknessNumber = Number(thickness);
    const widthNumber = Number(width);

    return (
        <Box
            className="biege-main-page"
            sx={{
                display: "grid",
                gridTemplateColumns: `${EDITOR_WIDTH} minmax(0, 1fr)`,
                gridTemplateAreas: `"editor preview"`,
                alignItems: "start",
                gap: PAGE_GAP,
                m: PAGE_GAP,
                [NARROW]: { display: "flex", flexDirection: "column", alignItems: "stretch", m: 0.5, gap: 1 }
            }}
        >
            <Paper
                variant="outlined"
                className="bending-preview-paper"
                sx={{ gridArea: "preview", display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}
            >
                <PreviewToolbar
                    rotation={rotationPreview ?? rotation}
                    bendIndex={bendIndex}
                    mirrored={mirrored}
                    onRotationChange={handleProfileRotationChange}
                    onRotationCommitted={handleProfileRotationCommitted}
                    onMirror={handleMirror}
                />

                <Box className="bending-preview-content" sx={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" }}>
                    <BendingPreview
                        profile={geometryProfile}
                        geometry={builtGeometry}
                        blankLength={blankLength}
                        bendSetups={bendSetups}
                        onSelectBend={handleSelectBend}
                        onSummaryChange={setSummary}
                        simulation={simulation}
                        rotationPreview={rotationPreview}
                        activeField={activeField}
                        onEditField={editField}
                        onEditPane={isNarrow ? openPane : undefined}
                    />
                </Box>
            </Paper>

            <Paper
                ref={sheetRef}
                variant="outlined"
                className="bending-editor-paper"
                onFocus={(e) => setActiveField(e.target.dataset.field ?? null)}
                onBlur={() => setActiveField(null)}
                sx={{
                    gridArea: "editor",
                    minWidth: 0,
                    pb: 1.5,
                    // ввод остаётся на экране, пока листаются графики; не влезает по высоте — своя прокрутка
                    position: "sticky",
                    top: (theme) => theme.spacing(PAGE_GAP),
                    maxHeight: (theme) => `calc(100vh - ${theme.spacing(2 * PAGE_GAP)})`,
                    overflowY: "auto",
                    [NARROW]: {
                        display: isSheetOpen ? "flex" : "none",
                        flexDirection: "column",
                        top: "auto",
                        bottom: "var(--covered, 0px)",
                        zIndex: 6,
                        mx: -0.5,
                        mb: -0.5,
                        pb: 0,
                        maxHeight: SHEET_MAX_HEIGHT,
                        overflow: "hidden",
                        borderBottom: 0,
                        borderRadius: "12px 12px 0 0",
                        boxShadow: 8,
                        [`& [data-pane]:not([data-pane="${pane}"])`]: { display: "none" }
                    }
                }}
            >
                {isNarrow && (
                    <Box {...handleProps} sx={{ flexShrink: 0, touchAction: "none", borderBottom: "1px solid", borderColor: "divider" }}>
                        <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "action.disabled", mx: "auto", mt: 0.75 }} />
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, pr: 0.5 }}>
                            <Tabs value={pane} onChange={(_, value) => setPane(value)} sx={{ minHeight: 44, flexShrink: 0, "& .MuiTab-root": { textTransform: "none", fontWeight: 600, minHeight: 44, minWidth: 0, px: 1.25 } }}>
                                <Tab value="profile" label="Profile" />
                                <Tab value="setup" label="Setup" />
                                <Tab value="part" label="Part" />
                            </Tabs>
                            <Summary summary={summary} blankLength={blankLength} sx={{ ml: "auto", gap: 1.25, "& > :last-of-type": { "@media (max-width: 24rem)": { display: "none" } } }} />
                            <IconButton aria-label="Close editing" onClick={() => closeSheet()} sx={{ flexShrink: 0 }}>
                                <KeyboardArrowDownIcon />
                            </IconButton>
                        </Box>
                    </Box>
                )}

                <Box sx={{ [NARROW]: { minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", pb: 1.5 } }}>
                {/* Деталь: имя, открыть сохранённую, сохранить в базу */}
                <Box data-pane="part" sx={{ px: 1.5, pt: 1.5 }}>
                    <PartBar
                        state={state}
                        orientation={partOrientation}
                        savedPart={savedPart}
                        invalidReason={partInvalidReason}
                        onNameChange={(name) => setState((prev) => ({ ...prev, name }))}
                        onOpen={openPartsDialog}
                        onNewFromCurrent={startPartFromCurrent}
                        onSaved={handlePartSaved}
                    />
                </Box>

                {/* Станок, материал, лист — от них зависит всё остальное */}
                <Box data-pane="setup">
                <SectionHeader title="Setup" sx={{ [NARROW]: { display: "none" } }} />
                <Box sx={{ px: 1.5, display: "flex", flexDirection: "column", gap: 0.75, [NARROW]: { pt: 1.5 } }}>
                    <SetupRow label="Machine">
                        <PickerButton
                            value={machine?.name}
                            detail={Number.isFinite(Number(machine?.rTool)) ? `tool radius ${machine.rTool} mm · K ${machine.kFactor ?? "—"}` : undefined}
                            onClick={openMachineDialog}
                        />
                    </SetupRow>
                    <SetupRow label="Material">
                        <PickerButton
                            value={material?.name}
                            detail={Number.isFinite(Number(material?.minFormingTemp))
                                ? `forming ${material.minFormingTemp}–${material.maxFormingTemp} °C`
                                : undefined}
                            onClick={openMaterialDialog}
                        />
                    </SetupRow>
                    <SetupRow label="Thickness">
                        <SizeField
                            value={thickness}
                            step="0.1"
                            ariaLabel="Thickness"
                            presets={THICKNESS_PRESETS}
                            error={!(thicknessNumber > 0)}
                            onChange={(value) => updateGeometry({ thickness: toNumberOrEmpty(value) })}
                        />
                    </SetupRow>
                    <SetupRow label="Width" hint="Part width along the bend line">
                        <SizeField
                            value={width}
                            step="1"
                            ariaLabel="Part width"
                            error={!(widthNumber > 0)}
                            onChange={(value) => updateGeometry({ width: toNumberOrEmpty(value) })}
                        />
                    </SetupRow>
                    <SetupRow label="Simulation">
                        <PickerButton {...describeSimulation(simulation)} onClick={openSimulationDialog} icon={<TuneIcon fontSize="small" />} />
                        {conditions.length > 0 && (
                            <Typography
                                title={`Your own conditions; standard: ${conditions.map((c) => `${c.label} ${c.standard} ${c.unit}`).join(", ")}`}
                                sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.35, mt: 0.4 }}
                            >
                                Changed: {conditions.map((c) => `${c.label} ${c.value === "" ? "—" : c.value} ${c.unit}`).join(", ")}
                            </Typography>
                        )}
                        {settingsError && (
                            <Typography sx={{ fontSize: "0.75rem", color: "warning.main", lineHeight: 1.35, mt: 0.4 }}>
                                Not saved to your account — applies until the page is reloaded.
                            </Typography>
                        )}
                    </SetupRow>
                </Box>
                </Box>

                {/* Профиль: полки и гибы таблицей */}
                <Box data-pane="profile">
                <SectionHeader
                    title="Profile"
                    action={(
                        <Button size="small" startIcon={<AddIcon fontSize="small" />} onClick={addBend} sx={{ textTransform: "none", py: 0, minHeight: 0, fontSize: "0.78rem" }}>
                            Add bend
                        </Button>
                    )}
                />
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                    {shelves.map((shelf, index) => (
                        <ProfileRow
                            key={index}
                            shelf={shelf}
                            bend={bends[index]}
                            index={index}
                            thickness={thicknessNumber}
                            bendIndex={bendIndex}
                            bendSide={bendSide}
                            isVertical={verticalShelfIndex === index}
                            onUpdate={updateGeometry}
                            onSelectBend={handleSelectBend}
                            onVerticalShelfChange={handleVerticalShelfChange}
                            onRemoveBend={removeBend}
                            canRemove={bends.length > 1}
                        />
                    ))}
                </Box>
                </Box>

                <Box data-pane="part">
                <SectionHeader title="Tools" />
                <Box sx={{ px: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
                    <Button variant="outlined" fullWidth startIcon={<InsightsIcon />} sx={{ textTransform: "none" }} onClick={() => setIsLogOpen(true)}>
                        Optimizer dashboard
                    </Button>
                    <Link
                        component="button"
                        type="button"
                        underline="hover"
                        onClick={() => navigate("/heating-methodology_de")}
                        sx={{ alignSelf: "center", display: "inline-flex", alignItems: "center", gap: 0.5, fontSize: "0.8rem" }}
                    >
                        <MenuBookIcon sx={{ fontSize: 16 }} />
                        Heating methodology
                    </Link>
                </Box>
                </Box>
                </Box>

                <BayesianLogDialog
                    open={isLogOpen}
                    onClose={() => setIsLogOpen(false)}
                    parentState={state}
                    setParentState={setState}
                    accuracyModes={ACCURACY_MODES}
                />

            </Paper>

            {/* Узкий экран: главные цифры и вход в правку — всегда под рукой, с любого места страницы */}
            {isNarrow && !isSheetOpen && (
                <Paper
                    variant="outlined"
                    className="no-print"
                    sx={{ position: "sticky", bottom: 0, zIndex: 5, mx: -0.5, mb: -0.5, px: 1.5, py: 0.75, display: "flex", alignItems: "center", gap: 2, borderWidth: "1px 0 0", borderRadius: 0 }}
                >
                    <Summary summary={summary} blankLength={blankLength} sx={{ gap: 2.5, flex: 1 }} />
                    <Button variant="contained" disableElevation startIcon={<EditIcon />} onClick={() => openPane(pane)} sx={{ textTransform: "none", minHeight: 44, px: 2.5, flexShrink: 0 }}>
                        Edit
                    </Button>
                </Paper>
            )}
        </Box>
    );
}
