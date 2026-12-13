// Параметры профиля короба по группам (справочник Box profiles); контур стенки — отдельной таблицей
export const BOX_GROUPS = [
    {
        title: "Heater",
        props: [
            { key: "heaterWidthMm", label: "Width", unit: "mm", hint: "heater oval width" },
            { key: "heaterHeightMm", label: "Height", unit: "mm", hint: "heater oval height; equal to the width — a round tube" },
            { key: "heaterOffsetMm", label: "Offset", unit: "mm", hint: "from the lip ends up to the bottom of the heater" },
            { key: "heaterEmissivity", label: "Emissivity", unit: "", step: 0.01, max: 1 }
        ]
    },
    {
        title: "Surfaces",
        props: [
            { key: "profileEmissivity", label: "Profile emissivity", unit: "", hint: "effective emissivity of the aluminium profile", step: 0.01, max: 1 },
            { key: "wallBrightness", label: "Wall brightness c", unit: "", hint: "walls seen through the slot relative to the heater: 0 — no exchange, 1 — like the heater", step: 0.05, max: 1 },
            { key: "profileHeating", label: "Profile heating β", unit: "", hint: "outer faces: (T profile − T air) / (mean heater temperature − T air); empty — at air temperature", step: 0.01, max: 1 }
        ]
    }
];
export const CONTOUR_HINT = "Wall, half of the section: y — across from the slot axis, x — up into the box from the lip ends. Point 1 — the lip end (x = 0); the other half is mirrored.";
