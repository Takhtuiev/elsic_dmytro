import React, { memo, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Box, IconButton, InputAdornment, Menu, MenuItem, TextField, Tooltip
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "../ui/uiKit";

export const ANGLE_PRESETS = [90, 120, 135, 150, 180];
const BUTTON_SIZE = 30;

// Значки в стиле Material (сетка 24, скруглённые концы); толщина линий не зависит от размера.
const iconProps = (size) => ({
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: { display: "block", flexShrink: 0 }
});

// Гиб: профиль с тупым углом, сектор угла залит, по краю — дуга; у открытого вида —
// шеврон стороны (вниз — к концу профиля, вверх — к началу, как строки в таблице)
const BendSelectIcon = ({ isSelected, bendSide, size = 24 }) => (
    <svg {...iconProps(size)}>
        <path d="M9.5 19 H16.5 A7 7 0 0 0 6.74 12.57 Z" fill="currentColor" fillOpacity="0.25" stroke="none" />
        <path d="M3.5 5 L9.5 19 H21" strokeWidth="2.4" />
        <path d="M16.5 19 A7 7 0 0 0 6.74 12.57" strokeWidth="1.3" />
        {isSelected && (
            <path d={bendSide === "toEnd" ? "M15 4.5 L18 7.5 L21 4.5" : "M15 7.5 L18 4.5 L21 7.5"} strokeWidth="1.8" />
        )}
    </svg>
);

// Вертикальная полка: полка (толстая линия, как в значке гиба) и вертикальная стрелка рядом
const VerticalIcon = ({ size = 20 }) => (
    <svg {...iconProps(size)}>
        <path d="M9 3 V21" strokeWidth="2.4" />
        <path d="M16 5 V19 M13 8 L16 5 L19 8 M13 16 L16 19 L19 16" strokeWidth="1.3" />
    </svg>
);

// Сторона размера длины полки: полка (толстая линия, как в других значках), выносные линии
// и размерная линия с её стороны; с другой стороны — такой же размер серым (вторая
// возможная сторона).
const SideDimension = ({ className, mirrored, opacity }) => (
    <g className={className} opacity={opacity} transform={mirrored ? "translate(24 0) scale(-1 1)" : undefined}>
        <g className="side-line">
            <path d="M10 4 H4.5 M10 20 H4.5" strokeWidth="1" />
            <path d="M6.5 5.2 V18.8 M5.2 7.3 L6.5 5.2 L7.8 7.3 M5.2 16.7 L6.5 18.8 L7.8 16.7" strokeWidth="1.3" />
        </g>
    </g>
);

const LegSideIcon = ({ side, size = 20 }) => (
    <svg {...iconProps(size)}>
        <path d="M12 4 V20" strokeWidth="2.4" />
        <SideDimension className="side-cur" mirrored={side === "right"} />
        <SideDimension className="side-alt" mirrored={side !== "right"} opacity={0.3} />
    </svg>
);

// Направление гиба: профиль идёт снизу вверх и сворачивает влево или вправо;
// пунктир — продолжение прямой, стрелка от него — в сторону гиба. Серым — гиб и стрелка
// в другую сторону.
const BendTurn = ({ className, mirrored, opacity }) => (
    <g className={className} opacity={opacity} transform={mirrored ? "translate(24 0) scale(-1 1)" : undefined}>
        <path className="turn-leg" d="M12 14 L3.41 7.13" strokeWidth="2.4" />
        <g className="turn-arrow">
            <path d="M12 5 A9 9 0 0 0 7.26 6.35" strokeWidth="1.1" />
            <path d="M7.97 6.77 L5.86 7.42 L6.65 5.36 Z" fill="currentColor" strokeWidth="0.5" />
        </g>
    </g>
);

const BendDirectionIcon = ({ direction, size = 20 }) => (
    <svg {...iconProps(size)}>
        <BendTurn className="turn-alt" mirrored={direction !== "right"} opacity={0.3} />
        <path d="M12 20 V14" strokeWidth="2.4" />
        <path d="M12 11.5 V3" strokeWidth="1" strokeDasharray="1.4 1.6" />
        <BendTurn className="turn-cur" mirrored={direction === "right"} />
    </svg>
);

const DeleteIcon = ({ size = 18 }) => (
    <svg {...iconProps(size)}>
        <path d="M6 6 L18 18 M18 6 L6 18" strokeWidth="1.8" />
    </svg>
);

const ChevronDownIcon = ({ size = 16 }) => (
    <svg {...iconProps(size)}>
        <path d="M7 10 L12 15 L17 10" strokeWidth="1.8" />
    </svg>
);

const ALLOWED_KEYS = new Set(["Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Tab", "Home", "End", "Enter", "Escape"]);

const handleNumberKeyDown = (e) => {
    if (ALLOWED_KEYS.has(e.key) || e.ctrlKey || e.metaKey) return;
    const hasSeparator = /[.,]/.test(e.currentTarget.value);
    if (!/^[0-9.,]$/.test(e.key) || (/[.,]/.test(e.key) && hasSeparator)) e.preventDefault();
};

// Только цифры и одна точка (запятая → точка); вставка из буфера тоже чистится
const sanitizeNumber = (value) => {
    const result = String(value).replace(/,/g, ".").replace(/[^0-9.]/g, "");
    const [first, ...rest] = result.split(".");
    return rest.length ? `${first}.${rest.join("")}` : result;
};

// Левая колонка: имя строки (L1, B1 …) и одновременно переключатель её вида —
// полка: «сделать вертикальной», гиб: «вид гиба с настройкой станка».
// Включённое состояние — акцентный цвет, рамка и лёгкий фон, поэтому видно сразу, какая полка вертикальна
// и какой гиб открыт.
const SELECTOR_WIDTH = 50;
const SELECTOR_WIDTH_TOUCH = 56;

const SelectorButton = ({ label, icon, active, disabled, onClick, ariaLabel, tooltip }) => {
    return (
        <Tooltip title={tooltip}>
            <span style={{ display: "inline-flex" }}>
                <Box
                    component="button"
                    type="button"
                    aria-label={ariaLabel}
                    aria-pressed={active}
                    disabled={disabled}
                    onClick={onClick}
                    sx={(theme) => ({
                        ...NUMERIC_SX,
                        width: SELECTOR_WIDTH,
                        height: BUTTON_SIZE,
                        [TOUCH]: { width: SELECTOR_WIDTH_TOUCH, height: TOUCH_SIZE },
                        p: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 0.4,
                        font: "inherit",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        cursor: disabled ? "default" : "pointer",
                        borderRadius: 1,
                        border: "1px solid",
                        borderColor: active ? theme.palette.primary.main : theme.palette.divider,
                        color: active ? theme.palette.primary.main : theme.palette.text.secondary,
                        bgcolor: active ? alpha(theme.palette.primary.main, 0.1) : "transparent",
                        transition: theme.transitions.create(["background-color", "border-color", "color"], { duration: 120 }),
                        "&:hover:not(:disabled)": {
                            color: theme.palette.primary.main,
                            borderColor: theme.palette.primary.main,
                            bgcolor: alpha(theme.palette.primary.main, active ? 0.16 : 0.04)
                        },
                        "&:focus-visible": { outline: `2px solid ${alpha(theme.palette.primary.main, 0.5)}`, outlineOffset: 1 },
                        "&:disabled": { color: theme.palette.text.disabled, borderColor: theme.palette.action.disabledBackground }
                    })}
                >
                    {icon}
                    <span>{label}</span>
                </Box>
            </span>
        </Tooltip>
    );
};

// Кнопка-инструмент без рамки: активная — цветом акцента
const toolButtonSx = (active = false, tone = "primary") => (theme) => ({
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    [TOUCH]: { width: TOUCH_SIZE, height: TOUCH_SIZE },
    p: 0,
    flexShrink: 0,
    borderRadius: 1,
    color: active ? theme.palette[tone].main : theme.palette.text.secondary,
    bgcolor: active ? alpha(theme.palette[tone].main, 0.1) : "transparent",
    "&:hover": {
        color: theme.palette[tone].main,
        bgcolor: alpha(theme.palette[tone].main, 0.08)
    },
    "&.Mui-disabled": { color: theme.palette.text.disabled }
});

// Компактное числовое поле без плавающей подписи (подпись — метка строки и шапка таблицы)
const NumberField = ({ field, ariaLabel, value, onChange, unit, error, helperText }) => (
    <TextField
        type="text"
        value={value ?? ""}
        size="small"
        fullWidth
        error={error}
        title={helperText || undefined}
        onKeyDown={handleNumberKeyDown}
        onChange={(e) => onChange(sanitizeNumber(e.target.value))}
        slotProps={{
            htmlInput: { inputMode: "decimal", "data-field": field, "aria-label": ariaLabel, style: { ...NUMERIC_SX, padding: "5px 8px", textAlign: "right" } },
            input: {
                endAdornment: unit && <InputAdornment position="end">{unit}</InputAdornment>
            }
        }}
    />
);

const UnitText = ({ children }) => <Box component="span" sx={{ fontSize: "0.78rem", color: "text.secondary", minWidth: 22 }}>{children}</Box>;

const ROW_PY = 0.4;
// Строка таблицы профиля: имя-переключатель вида | поле | инструменты (ширина колонок
// одинакова у полки и гиба, поэтому поля стоят столбцом)
const Row = ({ children, selected }) => (
    <Box
        sx={(theme) => ({
            display: "grid",
            gridTemplateColumns: `${SELECTOR_WIDTH}px minmax(0, 1fr) ${BUTTON_SIZE * 2 + 4}px`,
            [TOUCH]: { gridTemplateColumns: `${SELECTOR_WIDTH_TOUCH}px minmax(0, 1fr) ${TOUCH_SIZE * 2 + 4}px` },
            alignItems: "center",
            columnGap: 0.75,
            pl: 1,
            pr: 1,
            py: ROW_PY,
            bgcolor: selected ? alpha(theme.palette.primary.main, 0.05) : "transparent"
        })}
    >
        {children}
    </Box>
);

const Tools = ({ children }) => <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 0.25 }}>{children}</Box>;

const ProfileRow = memo(({
    shelf,
    bend,
    index,
    thickness,
    bendIndex,
    bendSide,
    onUpdate,
    onVerticalShelfChange,
    isVertical,
    onSelectBend,
    onRemoveBend,
    canRemove
}) => {
    const { t } = useTranslation();
    const [angleMenuAnchor, setAngleMenuAnchor] = useState(null);
    const isSelected = bendIndex === index;
    const viewLocked = bendIndex !== -1;

    const updateShelf = useCallback((field, value) => onUpdate({ path: ["shelves", index, field], value }), [onUpdate, index]);
    const updateBend = useCallback((field, value) => onUpdate({ path: ["bends", index, field], value }), [onUpdate, index]);

    const length = Number(shelf.length);
    const lengthError = shelf.length === "" || !Number.isFinite(length) || length < Number(thickness || 0);
    const angle = Number(bend?.angle);
    const angleError = bend && (bend.angle === "" || !Number.isFinite(angle) || angle < 90 || angle > 180);

    return (
        <>
            {/* Полка */}
            <Row>
                <SelectorButton
                    label={`L${index + 1}`}
                    icon={<VerticalIcon size={21} />}
                    active={isVertical}
                    disabled={viewLocked}
                    onClick={() => onVerticalShelfChange(index)}
                    ariaLabel={t("profile.legVertical", { n: index + 1 })}
                    tooltip={viewLocked
                        ? t("profile.bendViewOpen")
                        : isVertical ? t("profile.legIsVertical", { n: index + 1 }) : t("profile.legMakeVertical", { n: index + 1 })}
                />
                <NumberField
                    field={`shelves.${index}`}
                    ariaLabel={t("profile.legLength", { n: index + 1 })}
                    value={shelf.length}
                    onChange={(value) => updateShelf("length", value)}
                    unit={<UnitText>{t("units.mm")}</UnitText>}
                    error={lengthError}
                    helperText={lengthError ? t("profile.atLeast", { n: thickness }) : ""}
                />
                <Tools>
                    <Tooltip title={t(shelf.side === "right" ? "profile.measuredRight" : "profile.measuredLeft")}>
                        <IconButton
                            size="small"
                            aria-label={t("profile.switchSide")}
                            onClick={() => updateShelf("side", shelf.side === "right" ? "left" : "right")}
                            sx={toolButtonSx(false)}
                        >
                            <LegSideIcon side={shelf.side} size={24} />
                        </IconButton>
                    </Tooltip>
                    <Box sx={{ width: BUTTON_SIZE, [TOUCH]: { width: TOUCH_SIZE } }} />
                </Tools>
            </Row>

            {/* Гиб */}
            {bend && (
                <Row selected={isSelected}>
                    <SelectorButton
                        label={`B${index + 1}`}
                        icon={<BendSelectIcon size={21} isSelected={isSelected} bendSide={bendSide} />}
                        active={isSelected}
                        onClick={() => onSelectBend(index)}
                        ariaLabel={t("profile.bendView", { n: index + 1 })}
                        tooltip={isSelected
                            ? t("profile.bendViewSelected", { n: index + 1 })
                            : t("profile.bendShow", { n: index + 1 })}
                    />
                    <NumberField
                        field={`bends.${index}`}
                        ariaLabel={t("profile.bendAngle", { n: index + 1 })}
                        value={bend.angle}
                        onChange={(value) => updateBend("angle", value)}
                        error={angleError}
                        helperText={angleError ? t("profile.angleRange") : ""}
                        unit={
                            <Box sx={{ display: "flex", alignItems: "center" }}>
                                <UnitText>°</UnitText>
                                <IconButton
                                    size="small"
                                    aria-label={t("profile.anglePresets")}
                                    onClick={(e) => setAngleMenuAnchor(e.currentTarget)}
                                    sx={{ p: 0.1, color: "text.secondary", [TOUCH]: { p: 1, mr: -1 } }}
                                >
                                    <ChevronDownIcon />
                                </IconButton>
                            </Box>
                        }
                    />

                    <Menu anchorEl={angleMenuAnchor} open={Boolean(angleMenuAnchor)} onClose={() => setAngleMenuAnchor(null)}>
                        {ANGLE_PRESETS.map((preset) => (
                            <MenuItem
                                key={preset}
                                dense
                                selected={angle === preset}
                                onClick={() => {
                                    updateBend("angle", String(preset));
                                    setAngleMenuAnchor(null);
                                }}
                                sx={NUMERIC_SX}
                            >
                                {preset}°
                            </MenuItem>
                        ))}
                    </Menu>

                    <Tools>
                        <Tooltip title={t(bend.direction === "right" ? "profile.directionRight" : "profile.directionLeft")}>
                            <IconButton
                                size="small"
                                aria-label={t("profile.switchDirection")}
                                onClick={() => updateBend("direction", bend.direction === "right" ? "left" : "right")}
                                sx={toolButtonSx(false)}
                            >
                                <BendDirectionIcon direction={bend.direction} size={23} />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title={canRemove ? t("profile.deleteBend") : t("profile.needsBend")}>
                            <span style={{ display: "inline-flex" }}>
                                <IconButton
                                    size="small"
                                    aria-label={t("profile.deleteBend")}
                                    disabled={!canRemove}
                                    onClick={() => onRemoveBend(index)}
                                    sx={toolButtonSx(false, "error")}
                                >
                                    <DeleteIcon />
                                </IconButton>
                            </span>
                        </Tooltip>
                    </Tools>
                </Row>
            )}
        </>
    );
});

ProfileRow.displayName = "ProfileRow";
export default ProfileRow;
