import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "./uiKit";

export const CAPTION_SX = { fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 };

// Рамка значения, которое можно изменить на месте. Поля рамки — за счёт промежутков: текст стоит в одну линию с соседними
// строками; сама рамка тенью: места не занимает. На бумаге её нет
export const PLATE_SX = {
    zIndex: 1, px: "var(--plate, 6px)", mx: "calc(-1 * var(--plate, 6px))", borderRadius: 1, [TOUCH]: { minHeight: TOUCH_SIZE },
    "@media screen": {
        boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.divider}`,
        "&:hover, &[aria-expanded=true]": { boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.text.secondary}` }
    }
};
export const PlateArrow = () => <ArrowDropDownIcon className="no-print" sx={{ fontSize: "1.1rem", color: "primary.main", flexShrink: 0, verticalAlign: "middle" }} />;

// Значение с подписью сверху для строк со значениями. onClick — его можно изменить на месте: рамка, как у
// полей ввода, и стрелка; на бумаге их нет. isName — не число, а название: обычным шрифтом, и не влезшее обрезается
// (числа — никогда); mark — значок после значения. Тесная строка сужает рамки и шрифт переменными --plate (поле слева и справа; промежуток между
// рамками нужен больше двух полей) и --figure-size
export default function Figure({ label, value, onClick, isOpen, className, title, isName, mark }) {
    // в строке значения стоят на одной линии, даже если подпись у одних в две строки
    const boxSx = { minWidth: isName ? 0 : "auto", alignSelf: "flex-end", py: "3px" };
    const content = (
        <>
            {/* в тесной строке переносится единица: «Ширина, / мм» */}
            <Typography sx={{ ...CAPTION_SX, textAlign: "left" }}>{label}</Typography>
            <Typography component="div" sx={{ ...(!isName && NUMERIC_SX), fontSize: "var(--figure-size, 0.875rem)", fontWeight: 700, lineHeight: 1.3, color: "text.primary", display: "flex", alignItems: "center", maxWidth: "100%" }}>
                <Box component="span" sx={{ whiteSpace: "nowrap", ...(isName && { overflow: "hidden", textOverflow: "ellipsis" }) }}>{value}</Box>
                {mark}
                {onClick && <PlateArrow />}
            </Typography>
        </>
    );
    if (!onClick) return <Box className={className} title={title} sx={boxSx}>{content}</Box>;
    return (
        <ButtonBase
            className={className}
            title={title}
            aria-haspopup="true"
            aria-expanded={Boolean(isOpen)}
            onClick={onClick}
            sx={{ ...boxSx, ...PLATE_SX, alignSelf: "stretch", flexDirection: "column", justifyContent: "flex-end", alignItems: "flex-start" }}
        >
            {content}
        </ButtonBase>
    );
}
