// Справочник станков (из базы): выбор сверху, под ним параметры — на тех же местах, что в окне правки. Короб и ТЭН — в справочнике
// профилей коробов: у нагревателя ссылка на профиль и зазор до листа
import React, { useCallback, useMemo } from "react";
import { Box, Button, TextField, Typography } from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectCurrentDialog } from "../../../app/store/dialogSlice";
import { sameCatalogItem, useCatalog } from "../data/catalog";
import { PropertyTable, useListKeyboardNav, TABLES_GRID_SX } from "./settingsKit";
import { LibraryPicker, useLibraryEditing } from "./libraryEditing";

// Параметры нагревателя по группам; path — путь в объекте нагревателя. Нижний нагреватель наследует
// у верхнего всё, что у него не задано (так же считает модель)
export const HEATER_GROUPS = [
    {
        title: "Temperature",
        props: [
            { path: ["regulatorTemperatureC"], label: "Regulator set point", unit: "°C" },
            { path: ["heaterTemperatureFactor"], label: "Heater temperature factor", unit: "×", hint: "heater temperature above ambient relative to the set point", step: 0.01 }
        ]
    },
    {
        title: "Box and radiation",
        props: [
            { path: ["boxOpeningDistanceMm"], label: "Distance to sheet", unit: "mm", hint: "from the lip ends of the box to the sheet" },
            { path: ["radiationGain"], label: "Radiation gain", unit: "", hint: "correction of the heater radiation, from measurements", step: 0.01 }
        ]
    },
    {
        title: "Convection",
        props: [
            { path: ["convectiveHeatTransferCoefficient"], label: "Under the opening", unit: "W/(m²·K)" },
            { path: ["ambientConvectionCoefficient"], label: "Outside the opening", unit: "W/(m²·K)" },
            { path: ["convectionTransitionFactor"], label: "Hot-air spread", unit: "× dist.", hint: "transition width relative to the distance to sheet", step: 0.05 }
        ]
    },
    {
        title: "Regulator cycle",
        props: [
            { path: ["pid", "amplitudeC"], label: "Amplitude", unit: "°C" },
            { path: ["pid", "periodSeconds"], label: "Period", unit: "s" },
            { path: ["pid", "phaseSeconds"], label: "Phase", unit: "s", min: -1e9 },
            { path: ["pid", "shape"], label: "Waveform shape", unit: "", hint: "0 — sine, 1 — triangle", step: 0.01, min: -0.99, max: 1 }
        ]
    }
];
// Положение нейтрального слоя: зависит от радиуса, толщины и способа гибки, поэтому задаётся у станка
export const K_FACTOR_HINT = "neutral axis position from the inner surface, 0 … 0.5; from a test bend";
export const HEATER_COLUMNS = [{ key: "top", label: "Top" }, { key: "bottom", label: "Bottom" }];

export const getPath = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);

// Профили коробов верхнего и нижнего нагревателя: имя и кнопка, открывающая профиль в его справочнике.
// Нижний без своего профиля — профиль верхнего (серым)
export function BoxProfileLines({ machine }) {
    const dispatch = useDispatch();
    const { boxProfiles } = useCatalog({ autoload: false });
    const find = (id) => boxProfiles.find((b) => b.id === id);
    const top = find(machine?.heaters?.[0]?.boxProfileId);
    const ownBottom = find(machine?.heaters?.[1]?.boxProfileId);
    const open = (profile) => dispatch(openDialog({ id: "box", dialogType: "box", title: "Box profiles", data: { value: profile } }));
    // поля только для чтения — такие же, как поля выбора в окне правки
    const field = (label, profile, inherited) => (
        <TextField
            size="small"
            fullWidth
            label={label}
            value={!profile ? "—" : inherited ? `Same as top (${profile.name})` : profile.name}
            sx={inherited ? { "& input": { color: "text.disabled", fontStyle: "italic" } } : undefined}
            slotProps={{
                inputLabel: { shrink: true },
                input: {
                    readOnly: true,
                    endAdornment: profile && (
                        <Button size="small" onClick={() => open(profile)} sx={{ textTransform: "none", minWidth: 0, py: 0 }}>Open</Button>
                    )
                }
            }}
        />
    );
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
            <BoxProfileTitle />
            {field("Top", top, false)}
            {field("Bottom", ownBottom || top, !ownBottom)}
        </Box>
    );
}
export const BoxProfileTitle = () => (
    <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", pb: 0.35, borderBottom: "1px solid", borderColor: "text.disabled" }}>
        Box profile
    </Typography>
);
export const pathKey = (path) => path.join(".");
const isSet = (v) => v !== undefined && v !== null && v !== "";

export default function MachineContent({ value = {}, onChange }) {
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
        const t = getPath(top, p.path);
        const b = getPath(bottom, p.path);
        return {
            key: pathKey(p.path),
            label: p.label,
            hint: p.hint,
            unit: p.unit,
            values: { top: t, bottom: isSet(b) ? b : t },
            inherited: { bottom: !isSet(b) && isSet(t) }
        };
    });
    const generalRows = [
        { key: "rTool", label: "Tool radius", hint: "inner bend radius", unit: "mm", value: value?.rTool },
        { key: "kFactor", label: "K-factor", hint: K_FACTOR_HINT, unit: "", value: value?.kFactor },
        { key: "pidPhaseOffsetSeconds", label: "Regulator phase offset", unit: "s", value: value?.pidPhaseOffsetSeconds ?? 0, hint: "shifts both regulator cycles" }
    ];

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <LibraryPicker label="Machine" value={value} selectedIndex={selectedIndex} onSelect={select} editing={editing} />
            {value?.name && (
                <>
                    <Box sx={TABLES_GRID_SX}>
                        <BoxProfileLines machine={value} />
                        <PropertyTable title="General" rows={generalRows} />
                        {HEATER_GROUPS.map((g) => (
                            <PropertyTable key={g.title} title={g.title} rows={heaterRows(g)} columns={HEATER_COLUMNS} />
                        ))}
                    </Box>
                    <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>Grey — bottom heater takes the value of the top heater.</Typography>
                </>
            )}
        </Box>
    );
}
