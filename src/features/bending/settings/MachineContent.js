// Справочник станков (из базы): выбор сверху, под ним параметры — на тех же местах, что в окне правки. Короб и ТЭН — в справочнике
// профилей коробов: у нагревателя ссылка на профиль и зазор до листа
import React, { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, TextField, Typography } from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem, useCatalog } from "../data/catalog";
import { PropertyTable, useListKeyboardNav, TABLES_GRID_SX, fieldText } from "./settingsKit";
import { LibraryPicker, useLibraryEditing } from "./libraryEditing";

// Параметры нагревателя по группам; path — путь в объекте нагревателя. Нижний нагреватель наследует
// у верхнего всё, что у него не задано (так же считает модель)
export const HEATER_GROUPS = [
    {
        title: "machine.temperature",
        props: [
            { path: ["regulatorTemperatureC"], label: "machine.setPoint", unit: "°C" },
            { path: ["heaterTemperatureFactor"], label: "machine.tempFactor", unit: "×", hint: "machine.tempFactorHint", step: 0.01 }
        ]
    },
    {
        title: "machine.boxRadiation",
        props: [
            { path: ["boxOpeningDistanceMm"], label: "machine.distance", unit: "mm", hint: "machine.distanceHint" },
            { path: ["radiationGain"], label: "machine.gain", unit: "", hint: "machine.gainHint", step: 0.01 }
        ]
    },
    {
        title: "machine.convection",
        props: [
            { path: ["convectiveHeatTransferCoefficient"], label: "machine.underOpening", unit: "W/(m²·K)" },
            { path: ["ambientConvectionCoefficient"], label: "machine.outsideOpening", unit: "W/(m²·K)" },
            { path: ["convectionTransitionFactor"], label: "machine.spread", unit: "timesDistance", hint: "machine.spreadHint", step: 0.05 }
        ]
    },
    {
        title: "machine.cycle",
        props: [
            { path: ["pid", "amplitudeC"], label: "machine.amplitude", unit: "°C" },
            { path: ["pid", "periodSeconds"], label: "machine.period", unit: "s" },
            { path: ["pid", "phaseSeconds"], label: "machine.phase", unit: "s", min: -1e9 },
            { path: ["pid", "shape"], label: "machine.shape", unit: "", hint: "machine.shapeHint", step: 0.01, min: -0.99, max: 1 }
        ]
    }
];
// Положение нейтрального слоя: зависит от радиуса, толщины и способа гибки, поэтому задаётся у станка
export const heaterColumns = (t) => [{ key: "top", label: t("machine.top") }, { key: "bottom", label: t("machine.bottom") }];

export const getPath = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);

// Профили коробов верхнего и нижнего нагревателя: имя и кнопка, открывающая профиль в его справочнике.
// Нижний без своего профиля — профиль верхнего (серым)
export function BoxProfileLines({ machine }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const { boxProfiles } = useCatalog({ autoload: false });
    const find = (id) => boxProfiles.find((b) => b.id === id);
    const top = find(machine?.heaters?.[0]?.boxProfileId);
    const ownBottom = find(machine?.heaters?.[1]?.boxProfileId);
    const open = (profile) => dispatch(openDialog({ id: "box", dialogType: "box", title: t("box.title"), data: { value: profile } }));
    // поля только для чтения — такие же, как поля выбора в окне правки
    const field = (label, profile, inherited) => (
        <TextField
            size="small"
            fullWidth
            label={label}
            value={!profile ? "—" : inherited ? t("machine.sameAsTopNamed", { name: profile.name }) : profile.name}
            sx={inherited ? { "& input": { color: "text.disabled", fontStyle: "italic" } } : undefined}
            slotProps={{
                inputLabel: { shrink: true },
                input: {
                    readOnly: true,
                    endAdornment: profile && (
                        <Button size="small" onClick={() => open(profile)} sx={{ textTransform: "none", minWidth: 0, py: 0 }}>{t("common.open")}</Button>
                    )
                }
            }}
        />
    );
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
            <BoxProfileTitle />
            {field(t("machine.top"), top, false)}
            {field(t("machine.bottom"), ownBottom || top, !ownBottom)}
        </Box>
    );
}
export const BoxProfileTitle = () => {
    const { t } = useTranslation();
    return (
        <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", pb: 0.35, borderBottom: "1px solid", borderColor: "text.disabled" }}>
            {t("box.one")}
        </Typography>
    );
};
export const pathKey = (path) => path.join(".");
const isSet = (v) => v !== undefined && v !== null && v !== "";

export default function MachineContent({ value = {}, onChange }) {
    const { t } = useTranslation();
    const currentDialog = useSelector(selectCurrentDialog);
    const editing = useLibraryEditing("machine", value, onChange);
    const { entries } = editing;
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameCatalogItem(e.item, value)), [entries, value]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog));

    const top = value?.heaters?.[0];
    const bottom = value?.heaters?.[1];
    const heaterRows = (g) => g.props.map((p) => {
        const upper = getPath(top, p.path);
        const lower = getPath(bottom, p.path);
        return {
            key: pathKey(p.path),
            ...fieldText(t, p),
            unit: p.unit,
            values: { top: upper, bottom: isSet(lower) ? lower : upper },
            inherited: { bottom: !isSet(lower) && isSet(upper) }
        };
    });
    const generalRows = [
        { key: "rTool", label: t("machine.toolRadius"), hint: t("machine.toolRadiusHint"), unit: "mm", value: value?.rTool },
        { key: "kFactor", label: t("machine.kFactor"), hint: t("machine.kFactorHint"), unit: "", value: value?.kFactor },
        { key: "pidPhaseOffsetSeconds", label: t("machine.phaseOffset"), unit: "s", value: value?.pidPhaseOffsetSeconds ?? 0, hint: t("machine.phaseOffsetHint") }
    ];

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <LibraryPicker label={t("machine.title")} value={value} selectedIndex={selectedIndex} onSelect={select} editing={editing} />
            {value?.name && (
                <>
                    <Box sx={TABLES_GRID_SX}>
                        <BoxProfileLines machine={value} />
                        <PropertyTable title={t("machine.general")} rows={generalRows} />
                        {HEATER_GROUPS.map((g) => (
                            <PropertyTable key={g.title} title={t(g.title)} rows={heaterRows(g)} columns={heaterColumns(t)} />
                        ))}
                    </Box>
                    <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>{t("machine.greyNote")}</Typography>
                </>
            )}
        </Box>
    );
}
