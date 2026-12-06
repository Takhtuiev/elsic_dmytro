// Справочник станков: список слева, параметры выбранного справа
import React, { useCallback, useEffect, useMemo } from "react";
import { Box, Button, Typography } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import { useDispatch, useSelector } from "react-redux";
import { openDialog, selectCurrentDialog, selectLastReturnedData, clearDialogDataReturned } from "../../../app/store/dialogSlice";
import { LibraryLayout, PropertyTable, useListKeyboardNav } from "./settingsKit";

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
        title: "Radiation",
        props: [
            { path: ["heaterEmissivity"], label: "Heater emissivity", unit: "", step: 0.01, max: 1 },
            { path: ["radiationGain"], label: "Radiation gain", unit: "", step: 0.01 }
        ]
    },
    {
        title: "Box opening",
        props: [
            { path: ["boxOpeningWidthMm"], label: "Opening width", unit: "mm" },
            { path: ["boxOpeningDistanceMm"], label: "Distance to sheet", unit: "mm" }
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
export const HEATER_COLUMNS = [{ key: "top", label: "Top" }, { key: "bottom", label: "Bottom" }];

export const getPath = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
export const pathKey = (path) => path.join(".");
const isSet = (v) => v !== undefined && v !== null && v !== "";

const sameMachine = (a, b) => a === b || (a?.name != null && a?.name === b?.name);

export default function MachineContent({ value = {}, machines = {}, onChange }) {
    const dispatch = useDispatch();
    const currentDialog = useSelector(selectCurrentDialog);
    const lastReturnedData = useSelector(selectLastReturnedData);
    const entries = useMemo(() => Object.entries(machines).map(([key, item]) => ({ key, item })), [machines]);
    const selectedIndex = useMemo(() => entries.findIndex((e) => sameMachine(e.item, value)), [entries, value]);

    useEffect(() => {
        if (lastReturnedData?.dialogType !== "machine-edit") return;
        const updated = lastReturnedData?.data?.value;
        if (updated) onChange?.(updated);
        dispatch(clearDialogDataReturned());
    }, [lastReturnedData, onChange, dispatch]);

    const select = useCallback((e) => onChange?.(e.item), [onChange]);
    const getKey = useCallback((e) => e.key, []);
    useListKeyboardNav(entries, selectedIndex, select, getKey, Boolean(currentDialog));

    const handleEdit = () => dispatch(openDialog({ id: "machine-edit", dialogType: "machine-edit", title: "Edit machine", data: { value } }));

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
        { key: "pidPhaseOffsetSeconds", label: "Regulator phase offset", unit: "s", value: value?.pidPhaseOffsetSeconds ?? 0, hint: "shifts both regulator cycles" }
    ];

    return (
        <LibraryLayout
            title="Machines"
            items={entries}
            isSelected={(e) => sameMachine(e.item, value)}
            onSelect={select}
            getKey={getKey}
            getLabel={(e) => e.item?.name || e.key}
            empty="Select a machine from the list"
        >
            {value?.name && (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                        <Typography noWrap sx={{ fontSize: "1rem", fontWeight: 700, flex: 1, minWidth: 0 }}>{value.name}</Typography>
                        <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={handleEdit} sx={{ textTransform: "none" }}>
                            Edit
                        </Button>
                    </Box>

                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 3, rowGap: 1.75, alignItems: "start" }}>
                        <PropertyTable title="General" rows={generalRows} />
                        {HEATER_GROUPS.map((g) => (
                            <PropertyTable key={g.title} title={g.title} rows={heaterRows(g)} columns={HEATER_COLUMNS} />
                        ))}
                    </Box>
                    <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>Grey — bottom heater takes the value of the top heater.</Typography>
                </Box>
            )}
        </LibraryLayout>
    );
}
