import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, CircularProgress, IconButton, Paper, Typography } from "@mui/material";
import TuneIcon from "@mui/icons-material/Tune";
import InsightsIcon from "@mui/icons-material/Insights";
import MenuBookIcon from "@mui/icons-material/MenuBookOutlined";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import { ANGLE_PRESETS } from "./editor/ProfileRow";
import useProfileEditing, { INITIAL_VIEW, generalView, profileOf } from "./editor/useProfileEditing";
import PreviewToolbar from "./preview/PreviewToolbar";
import BendingPreview from "./preview/BendingPreview";
import Figure from "./ui/Figure";
import { PresetPopover, ValuePopover } from "./ui/DraftPopover";
import SimulationBar from "./settings/SimulationBar";
import CatalogMenu from "./settings/CatalogMenu";
import PartMenu from "./parts/PartMenu";
import { partSaveProblem } from "./parts/PartEditContent";
import { copyName, partContent, sameContent, savedContent } from "./parts/partContent";
import usePartSaving from "./parts/usePartSaving";
import { TOUCH, TOUCH_SIZE } from "./ui/uiKit";
import { calculateMass } from "./simulation/bendingMetrics";
import { valueKey } from "./simulation/physicsProfile";
import {
    calculateBlankLength,
    calculateOuterLengthToEnd,
    calculateBendingMachineParams
} from "./geometry/Calculations";
import buildProfileGeometry from "./geometry/BuildProfileGeometry";
import { getPreferredSide } from "./geometry/profileViewMath";
import { setProfile } from "./bendingSlice";
import { openDialog, selectLastReturnedData, clearDialogDataReturned } from "../../app/store/dialogSlice";
import { fetchPart, fetchParts, loadCatalog, useCatalog } from "./data/catalog";
import ConfirmDialog from "../../shared/ui/ConfirmDialog";
import { errorText } from "../../shared/i18n/errorText";
import { formatNumber } from "../../shared/i18n/format";
import { BayesianLogDialog } from "./optimizer/BayesianLogDialog";
import { getApplicableTasks } from "./optimizer/optimizer.config";
import { createSimulation, retargetSimulation, savedSimulation } from "./simulation/simulationSettings";
import { useAuth } from "../../shared/auth/AuthProvider";

const PAGE_GAP = 1.5;
const THICKNESS_PRESETS = [2, 3, 4, 5, 6, 8, 10];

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

    view: INITIAL_VIEW
});

// Деталь при первом открытии страницы: последняя открытая или сохранённая в этом браузере, иначе первая
// из базы (по имени); нет деталей или база недоступна — пример по умолчанию
const LAST_PART_KEY = "bending.lastPartId";
const rememberLastPart = (id) => { try { if (id) window.localStorage.setItem(LAST_PART_KEY, id); } catch { /* недоступно */ } };
const lastPartId = () => { try { return window.localStorage.getItem(LAST_PART_KEY); } catch { return null; } };

const toolSx = { textTransform: "none", [TOUCH]: { minHeight: TOUCH_SIZE } };

const isPositive = (v) => Number(v) > 0;

// Строка под чертежом: заготовка — длина, ширина, толщина — и её масса. Ширина и толщина меняются прямо здесь
const BlankBar = ({ blankLength, width, thickness, mass, onChange }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(null); // { what: "width" | "thickness", anchor }
    const show = (what) => (e) => setOpen({ what, anchor: e.currentTarget });
    const size = (v) => (isPositive(v) ? formatNumber(Number(v)) : "—");
    const popover = open && { anchor: open.anchor, isValid: isPositive, unit: "mm", onApply: (value) => onChange({ [open.what]: value }), onClose: () => setOpen(null) };
    return (
        <Box sx={{ minHeight: 46, px: { xs: 1, sm: 1.5 }, py: "3px", display: "flex", alignItems: "center", columnGap: { xs: 2, sm: 3 }, borderTop: "1px solid", borderColor: "divider" }}>
            <Figure label={t("bar.blank")} value={Number.isFinite(blankLength) ? formatNumber(blankLength, 2) : "—"} />
            <Figure label={t("bar.width")} value={size(width)} title={t("profile.widthHint")} isOpen={open?.what === "width"} onClick={show("width")} />
            <Figure label={t("bar.thickness")} value={size(thickness)} isOpen={open?.what === "thickness"} onClick={show("thickness")} />
            <Figure label={t("bar.mass")} value={Number.isFinite(mass) ? formatNumber(mass, 3) : "—"} />
            {open?.what === "width" && <ValuePopover {...popover} initial={width} label={t("parts.width")} hint={t("profile.widthHint")} />}
            {open?.what === "thickness" && <PresetPopover {...popover} initial={thickness} presets={THICKNESS_PRESETS} label={t("bar.otherThickness")} />}
        </Box>
    );
};

// Размер, на который нажали на чертеже: длина полки или угол гиба (field — «shelves.0», «bends.1»)
const DimensionPopover = ({ field, anchor, geometry, onChange, onClose }) => {
    const { t } = useTranslation();
    const [collection, position] = field.split(".");
    const index = Number(position);
    const isLeg = collection === "shelves";
    const key = isLeg ? "length" : "angle";
    const common = { anchor, initial: Number(geometry[collection][index][key]), onApply: (value) => onChange({ path: [collection, index, key], value }), onClose };
    const min = Number(geometry.thickness);
    return isLeg
        ? <ValuePopover {...common} unit="mm" label={t("profile.legLength", { n: index + 1 })} hint={t("profile.atLeast", { n: formatNumber(min) })} isValid={(v) => v !== "" && v >= min} />
        : <PresetPopover {...common} unit="°" label={t("profile.bendAngle", { n: index + 1 })} presets={ANGLE_PRESETS} formatPreset={(v) => `${v}°`} isValid={(v) => v >= 90 && v <= 180} />;
};

const viewFromPart = (part) => ({ ...INITIAL_VIEW, rotation: Number(part.rotation) || 0, mirrored: Boolean(part.mirrored) });
const geometryFromPart = (part) => ({
    thickness: part.thickness,
    width: part.width,
    shelves: part.shelves.map((s) => ({ ...s })),
    bends: part.bends.map((b) => ({ ...b }))
});

// Состояние расчёта из сохранённой детали: геометрия, материал (если он ещё есть в справочнике), вид
const stateFromPart = (part, materials, machine, settings) => {
    const material = (part.materialId && materials.find((m) => m.id === part.materialId)) || materials[0];
    const base = createInitialState(material, machine, settings);
    return {
        ...base,
        name: part.name,
        part: { id: part.id, version: part.version },
        geometry: geometryFromPart(part),
        view: viewFromPart(part)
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
    const { t } = useTranslation();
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
                    <Typography sx={{ fontWeight: 600 }}>{t("loading.unavailable")}</Typography>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", maxWidth: 420 }}>
                        {catalog.error ? errorText(catalog.error) : t("loading.empty")}
                    </Typography>
                    <Button variant="outlined" size="small" onClick={() => loadCatalog({ force: true }).catch(() => {})} sx={{ textTransform: "none" }}>
                        {t("common.tryAgain")}
                    </Button>
                </>
            ) : (
                <>
                    <CircularProgress size={28} />
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>{defaults ? t("loading.part") : t("loading.library")}</Typography>
                </>
            )}
        </Box>
    );
}

function BendingWorkspace({ initialState }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const navigate = useNavigate();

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

    useEffect(() => {
        dispatch(setProfile(state));
    }, [state, dispatch]);

    // Параметры симуляции — личная настройка: в следующий раз расчёт начнётся с них
    const applySimulation = useCallback((simulation) => {
        // ничего не изменилось — и сохранять нечего (если прошлое сохранение удалось)
        if (!settingsError && valueKey(simulation) === valueKey(state.simulation)) return;
        setState((prev) => ({ ...prev, simulation }));
        saveSettings({ simulation: savedSimulation(simulation, savedSettings) });
    }, [state.simulation, saveSettings, savedSettings, settingsError]);

    const chooseCatalogItem = useCallback((kind, item) => setState((prev) => ({
        ...prev,
        [kind]: item,
        ...(kind === "material" && { simulation: retargetSimulation(prev.simulation, prev.material, item) })
    })), []);

    // Выбор детали, материала или станка на месте; kind остаётся и у закрытого списка — он закрывается плавно
    const [choice, setChoice] = useState({ kind: "material", anchor: null });
    const openedChoice = choice.anchor ? choice.kind : null;
    const openChoice = useCallback((kind) => (e) => setChoice({ kind, anchor: e.currentTarget }), []);
    const closeChoice = () => setChoice((prev) => ({ ...prev, anchor: null }));

    // Деталь расчёта: что в ней отличается от базы. Точка отсчёта для «несохранённая работа пропадёт» — как её открыли,
    // создали или сохранили: нетронутый пример не жалко
    const savedPart = state.part?.id ? catalog.parts.find((p) => p.id === state.part.id) ?? null : null;
    const content = useMemo(() => partContent(state), [state]);
    const isChanged = !savedPart || !sameContent(content, savedContent(savedPart));
    const unsaved = !isChanged ? null : t(savedPart ? "part.unsaved" : state.part ? "part.deleted" : "part.notSaved");
    const openedContent = useRef(content);

    const handlePartSaved = useCallback((item) => {
        rememberLastPart(item.id);
        openedContent.current = savedContent(item);
        setState((prev) => ({ ...prev, name: item.name, part: { id: item.id, version: item.version } }));
    }, []);
    const { save: savePart, busy: isSavingPart, notice: partNotice, clear: clearPartNotice } = usePartSaving(catalog.parts, handlePartSaved);

    // Открыть сохранённую деталь: геометрия, вид и материал (если он ещё есть в справочнике)
    const openPart = (part) => {
        const partMaterial = part.materialId ? catalog.materials.find((m) => m.id === part.materialId) : null;
        const next = {
            ...state,
            name: part.name,
            part: { id: part.id, version: part.version },
            material: partMaterial || state.material,
            ...(partMaterial && { simulation: retargetSimulation(state.simulation, state.material, partMaterial) }),
            geometry: geometryFromPart(part),
            view: viewFromPart(part)
        };
        rememberLastPart(part.id);
        openedContent.current = partContent(next);
        clearPartNotice();
        setState(next);
    };
    // Деталь, которую выбрали, пока в открытой есть несохранённая работа, — сначала спросить
    const [partToOpen, setPartToOpen] = useState(null);
    const choosePart = (part) => {
        if (part.id === state.part?.id && !isChanged) return;
        if (isChanged && !sameContent(content, openedContent.current)) setPartToOpen(part);
        else openPart(part);
    };
    // Окно детали. Новая — на основе текущей: та же геометрия и материал, новое имя
    const openPartEditor = (isNew) => dispatch(openDialog({
        id: isNew ? "part-new" : "part-edit",
        dialogType: isNew ? "part-new" : "part-edit",
        title: t(isNew ? "part.newTitle" : "part.editTitle"),
        data: {
            value: {
                name: isNew ? copyName(t, state.name, catalog.parts.map((p) => p.name)) : state.name,
                part: isNew ? null : state.part,
                geometry: state.geometry,
                view: generalView(state.view),
                material: state.material,
                machine: state.machine
            },
            selectName: isNew
        }
    }));

    // Результат окон
    // Результаты окон правки справочников (*-edit, *-new) — не здесь: их сохраняет окно справочника, которое
    // после закрытия окна правки монтируется заново (содержимое окна — в портале, на рендер позже),
    // поэтому чужой результат не сбрасывается
    useEffect(() => {
        if (!lastReturnedData) return;
        const { dialogType, data } = lastReturnedData;
        if (!["material", "machine", "simulation", "part-edit", "part-new", "box"].includes(dialogType)) return;
        const value = data?.value;

        if (value && dialogType === "simulation") applySimulation(value);
        if (value !== undefined && ["material", "machine"].includes(dialogType)) chooseCatalogItem(dialogType, value);
        // Окно детали: применить к расчёту, сохранить (onlyApply — нет) или деталь удалена
        if (["part-edit", "part-new"].includes(dialogType)) {
            if (data?.deleted) setState((prev) => ({ ...prev, part: null }));
            if (value) {
                const { name, part, geometry: nextGeometry, view: nextView } = value;
                const next = { ...state, name, part, geometry: nextGeometry, view: generalView(nextView) };
                clearPartNotice();
                setState(next);
                if (!data.onlyApply) savePart(next);
            }
        }
        dispatch(clearDialogDataReturned());
    }, [lastReturnedData, dispatch, applySimulation, chooseCatalogItem, state, savePart, clearPartNotice]);

    const { material, machine, geometry, simulation, view } = state;
    const { thickness, width, shelves, bends } = geometry;
    const { rotation, mirrored, bendIndex, bendSide } = view;
    const { updateGeometry, selectBend, rotate, mirror } = useProfileEditing(setState);

    const geometryProfile = useMemo(() => profileOf(state), [state]);
    const builtGeometry = useMemo(() => buildProfileGeometry(geometryProfile), [geometryProfile]);

    const handleRotationChange = useCallback((value) => setRotationPreview(Number(value)), []);
    const handleRotationCommitted = useCallback((value) => {
        rotate(value);
        setRotationPreview(null);
    }, [rotate]);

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

    // Размер, который правят прямо на чертеже: { field, anchor }
    const [dimension, setDimension] = useState(null);
    const editDimension = useCallback((field, anchor) => setDimension({ field, anchor }), []);

    const blankLength = useMemo(() => calculateBlankLength(geometryProfile), [geometryProfile]);
    const mass = calculateMass(blankLength, Number(width), Number(thickness), Number(material?.density));
    const [heatingTimeS, setHeatingTimeS] = useState(null); // рассчитанное — для окна параметров симуляции

    const openMaterialDialog = useCallback(() => {
        dispatch(openDialog({ id: "material", dialogType: "material", title: t("profile.material"), data: { value: material } }));
    }, [dispatch, material, t]);

    const openMachineDialog = useCallback(() => {
        dispatch(openDialog({ id: "machine", dialogType: "machine", title: t("machine.title"), data: { value: machine } }));
    }, [dispatch, machine, t]);

    const openSimulationDialog = useCallback(() => {
        dispatch(openDialog({
            id: "simulation",
            dialogType: "simulation",
            title: t("sim.title"),
            data: { value: simulation, material, heatingTimeS }
        }));
    }, [dispatch, simulation, material, heatingTimeS, t]);

    return (
        <Box className="biege-main-page" sx={{ m: { xs: 0.5, sm: PAGE_GAP } }}>
            <Paper variant="outlined" className="bending-preview-paper" sx={{ display: "flex", flexDirection: "column", overflow: "clip", minWidth: 0 }}>
                <PreviewToolbar
                    rotation={rotationPreview ?? rotation}
                    bendIndex={bendIndex}
                    mirrored={mirrored}
                    onRotationChange={handleRotationChange}
                    onRotationCommitted={handleRotationCommitted}
                    onMirror={mirror}
                />

                <Box className="bending-preview-content" sx={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "clip" }}>
                    <BendingPreview
                        profile={geometryProfile}
                        geometry={builtGeometry}
                        bendSetups={bendSetups}
                        onSelectBend={selectBend}
                        onHeatingTimeChange={setHeatingTimeS}
                        simulation={simulation}
                        rotationPreview={rotationPreview}
                        activeField={dimension?.field}
                        onPressField={editDimension}
                        unsaved={unsaved}
                        openChoice={openChoice}
                        openedChoice={openedChoice}
                        partNotice={partNotice}
                        blankBar={<BlankBar blankLength={blankLength} width={width} thickness={thickness} mass={mass} onChange={updateGeometry} />}
                        simulationBar={<SimulationBar simulation={simulation} material={material} heatingTimeS={heatingTimeS} onChange={applySimulation} saveError={settingsError} />}
                        simulationSettingsButton={(
                            <IconButton className="no-print" size="small" color="primary" aria-label={t("sim.all")} title={t("sim.all")} onClick={openSimulationDialog}
                                        sx={{ my: -1, [TOUCH]: { width: TOUCH_SIZE, height: TOUCH_SIZE } }}>
                                <TuneIcon fontSize="small" />
                            </IconButton>
                        )}
                        tools={(
                            <Box className="no-print" sx={{ px: { xs: 0.75, sm: 1.5 }, pt: 1, display: "flex", flexWrap: "wrap", gap: 1 }}>
                                {/* оптимизировать нечего, если у ТЭНов станка нет ПИД-колебаний */}
                                {getApplicableTasks({ machine }).length > 0 && (
                                    <Button size="small" startIcon={<InsightsIcon />} onClick={() => setIsLogOpen(true)} sx={toolSx}>{t("tools.optimizer")}</Button>
                                )}
                                <Button size="small" startIcon={<MenuBookIcon />} onClick={() => navigate("/heating-methodology")} sx={toolSx}>{t("tools.methodology")}</Button>
                            </Box>
                        )}
                    />
                </Box>
            </Paper>

            {dimension && <DimensionPopover {...dimension} geometry={geometry} onChange={updateGeometry} onClose={() => setDimension(null)} />}

            <PartMenu
                anchor={openedChoice === "part" ? choice.anchor : null}
                currentId={state.part?.id}
                canSave={isChanged}
                isSaving={isSavingPart || Boolean(partSaveProblem(t, state))}
                onSelect={choosePart}
                onSave={() => savePart(state)}
                onEdit={() => openPartEditor(false)}
                onNew={() => openPartEditor(true)}
                onClose={closeChoice}
            />
            <ConfirmDialog
                open={Boolean(partToOpen)}
                title={t("part.openTitle", { name: partToOpen?.name })}
                confirmLabel={t("common.open")}
                onConfirm={() => { openPart(partToOpen); setPartToOpen(null); }}
                onClose={() => setPartToOpen(null)}
            >
                {t("part.openText", { name: state.name || t("part.untitled") })}
            </ConfirmDialog>
            {choice.kind !== "part" && (
                <CatalogMenu
                    kind={choice.kind}
                    anchor={choice.anchor}
                    items={choice.kind === "material" ? catalog.materials : catalog.machines}
                    value={state[choice.kind]}
                    onSelect={(item) => chooseCatalogItem(choice.kind, item)}
                    onOpenLibrary={choice.kind === "material" ? openMaterialDialog : openMachineDialog}
                    onClose={closeChoice}
                />
            )}

            <BayesianLogDialog
                open={isLogOpen}
                onClose={() => setIsLogOpen(false)}
                parentState={state}
                setParentState={setState}
            />
        </Box>
    );
}
