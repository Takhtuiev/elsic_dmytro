// Параметры профиля короба по группам (справочник Box profiles); контур стенки — отдельной таблицей
export const BOX_GROUPS = [
    {
        title: "box.heater",
        props: [
            { key: "heaterWidthMm", label: "box.width", unit: "mm", hint: "box.widthHint" },
            { key: "heaterHeightMm", label: "box.height", unit: "mm", hint: "box.heightHint" },
            { key: "heaterOffsetMm", label: "box.offset", unit: "mm", hint: "box.offsetHint" },
            { key: "heaterEmissivity", label: "box.emissivity", unit: "", step: 0.01, max: 1 }
        ]
    },
    {
        title: "box.surfaces",
        props: [
            { key: "profileEmissivity", label: "box.profileEmissivity", unit: "", hint: "box.profileEmissivityHint", step: 0.01, max: 1 },
            { key: "wallBrightness", label: "box.brightness", unit: "", hint: "box.brightnessHint", step: 0.05, max: 1 },
            { key: "profileHeating", label: "box.profileHeating", unit: "", hint: "box.profileHeatingHint", step: 0.01, max: 1 }
        ]
    }
];
