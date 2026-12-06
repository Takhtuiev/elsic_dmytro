import React, { memo, useCallback, useState } from "react";
import {
    Box, IconButton, InputAdornment, Menu, MenuItem, TextField, Tooltip
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import DeleteIcon from "@mui/icons-material/Clear";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import { NUMERIC_SX } from "./uiKit";

const ANGLE_PRESETS = [90, 120, 135, 150, 180];
const BUTTON_SIZE = 30;

const BendSelectIcon = ({ isSelected, bendSide }) => (
    <svg width="24" height="24" viewBox="0 0 28 28" fill="none" style={{ display: "block", flexShrink: 0 }}>
        <path d="M2.25 7 L10 20.42 L25.5 20.42" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M17 20.42 A7 7 0 0 0 6.5 14.36" stroke="currentColor" strokeWidth=".8" strokeLinecap="round" />
        {isSelected && (
            <path
                d={bendSide === "toEnd" ? "M10 5 L14 9 L18 5" : "M10 9 L14 5 L18 9"}
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        )}
    </svg>
);

const VerticalIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ display: "block", flexShrink: 0 }}>
        <path d="M11 1V23M13 1V23" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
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

// Метка строки: L1, B1 …
const RowTag = ({ children, active }) => (
    <Box
        sx={{
            ...NUMERIC_SX,
            width: 24,
            flexShrink: 0,
            fontSize: "0.72rem",
            fontWeight: 700,
            color: active ? "primary.main" : "text.secondary"
        }}
    >
        {children}
    </Box>
);

// Кнопка-инструмент без рамки: активная — цветом акцента
const toolButtonSx = (active = false, tone = "primary") => (theme) => ({
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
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
const NumberField = ({ ariaLabel, value, onChange, unit, error, helperText }) => (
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
            htmlInput: { inputMode: "decimal", "aria-label": ariaLabel, style: { ...NUMERIC_SX, padding: "5px 8px", textAlign: "right" } },
            input: {
                endAdornment: unit && <InputAdornment position="end">{unit}</InputAdornment>
            }
        }}
    />
);

const UnitText = ({ children }) => <Box component="span" sx={{ fontSize: "0.78rem", color: "text.secondary", minWidth: 22 }}>{children}</Box>;

const ROW_PY = 0.4;
const RAIL_WIDTH = 12;
const LEG_STROKE = 4;
const JOINT_SIZE = 10;

// Схема профиля слева от таблицы: полка — толстый отрезок, гиб — узел на линии.
// Сверху вниз читается как цепочка L1 → B1 → L2 …; вертикальная полка и выбранный гиб — цветом акцента.
const Rail = ({ kind, first, last, active }) => (
    <Box
        aria-hidden
        sx={(theme) => {
            const legColor = active ? theme.palette.primary.main : theme.palette.text.disabled;
            return {
                position: "relative",
                alignSelf: "stretch",
                my: -ROW_PY,
                "&::before": {
                    content: '""',
                    position: "absolute",
                    left: "50%",
                    transform: "translateX(-50%)",
                    top: first ? "50%" : 0,
                    bottom: last ? "50%" : 0,
                    width: kind === "leg" ? LEG_STROKE : 2,
                    borderRadius: LEG_STROKE / 2,
                    bgcolor: kind === "leg" ? legColor : theme.palette.text.disabled
                },
                ...(kind === "bend" && {
                    "&::after": {
                        content: '""',
                        position: "absolute",
                        left: "50%",
                        top: "50%",
                        transform: "translate(-50%, -50%)",
                        width: JOINT_SIZE,
                        height: JOINT_SIZE,
                        borderRadius: "50%",
                        boxSizing: "border-box",
                        border: "2px solid",
                        borderColor: active ? theme.palette.primary.main : theme.palette.text.disabled,
                        bgcolor: active ? theme.palette.primary.main : theme.palette.background.paper
                    }
                })
            };
        }}
    />
);

// Строка таблицы профиля: схема | метка | поле | инструменты (ширина инструментов одинакова у полки
// и гиба, поэтому поля стоят столбцом)
const Row = ({ children, selected }) => (
    <Box
        sx={(theme) => ({
            display: "grid",
            gridTemplateColumns: `${RAIL_WIDTH}px 24px minmax(0, 1fr) ${BUTTON_SIZE * 3 + 8}px`,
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
                <Rail kind="leg" first={index === 0} last={!bend} active={isVertical} />
                <RowTag>L{index + 1}</RowTag>
                <NumberField
                    ariaLabel={`Leg ${index + 1} length`}
                    value={shelf.length}
                    onChange={(value) => updateShelf("length", value)}
                    unit={<UnitText>mm</UnitText>}
                    error={lengthError}
                    helperText={lengthError ? `At least ${thickness} mm` : ""}
                />
                <Tools>
                    <Tooltip title={`Leg side: ${shelf.side === "right" ? "right" : "left"} — click to switch`}>
                        <IconButton
                            size="small"
                            aria-label="Switch leg side"
                            onClick={() => updateShelf("side", shelf.side === "right" ? "left" : "right")}
                            sx={toolButtonSx(false)}
                        >
                            {shelf.side === "right" ? <ArrowForwardIcon fontSize="small" /> : <ArrowBackIcon fontSize="small" />}
                        </IconButton>
                    </Tooltip>
                    <Tooltip title={viewLocked ? "Unavailable while a bend view is selected" : isVertical ? "Leg is vertical — click to flip" : "Make leg vertical"}>
                        <span style={{ display: "inline-flex" }}>
                            <IconButton
                                size="small"
                                aria-label="Make leg vertical"
                                aria-pressed={isVertical}
                                onClick={() => onVerticalShelfChange(index)}
                                disabled={viewLocked}
                                sx={toolButtonSx(isVertical)}
                            >
                                <VerticalIcon />
                            </IconButton>
                        </span>
                    </Tooltip>
                    <Box sx={{ width: BUTTON_SIZE }} />
                </Tools>
            </Row>

            {/* Гиб */}
            {bend && (
                <Row selected={isSelected}>
                    <Rail kind="bend" active={isSelected} />
                    <RowTag active={isSelected}>B{index + 1}</RowTag>
                    <NumberField
                        ariaLabel={`Bend ${index + 1} angle`}
                        value={bend.angle}
                        onChange={(value) => updateBend("angle", value)}
                        error={angleError}
                        helperText={angleError ? "Allowed range 90°–180°" : ""}
                        unit={
                            <Box sx={{ display: "flex", alignItems: "center" }}>
                                <UnitText>°</UnitText>
                                <IconButton
                                    size="small"
                                    aria-label="Angle presets"
                                    onClick={(e) => setAngleMenuAnchor(e.currentTarget)}
                                    sx={{ p: 0.1, color: "text.secondary" }}
                                >
                                    <KeyboardArrowDownIcon fontSize="small" />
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
                        <Tooltip title={`Bend direction: ${bend.direction} — click to switch`}>
                            <IconButton
                                size="small"
                                aria-label="Switch bend direction"
                                onClick={() => updateBend("direction", bend.direction === "right" ? "left" : "right")}
                                sx={toolButtonSx(false)}
                            >
                                {bend.direction === "right"
                                    ? <RedoIcon fontSize="small" style={{ transform: "rotate(-90deg)" }} />
                                    : <UndoIcon fontSize="small" style={{ transform: "rotate(90deg)" }} />}
                            </IconButton>
                        </Tooltip>
                        <Tooltip title={isSelected ? "Bend view — click to switch side or close" : "Show bend view with machine settings"}>
                            <IconButton
                                size="small"
                                aria-label="Bend view"
                                aria-pressed={isSelected}
                                onClick={() => onSelectBend(index)}
                                sx={toolButtonSx(isSelected)}
                            >
                                <BendSelectIcon isSelected={isSelected} bendSide={bendSide} />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title={canRemove ? "Delete bend" : "A profile needs at least one bend"}>
                            <span style={{ display: "inline-flex" }}>
                                <IconButton
                                    size="small"
                                    aria-label="Delete bend"
                                    disabled={!canRemove}
                                    onClick={() => onRemoveBend(index)}
                                    sx={toolButtonSx(false, "error")}
                                >
                                    <DeleteIcon fontSize="small" />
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
