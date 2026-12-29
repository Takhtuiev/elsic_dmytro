import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "./uiKit";

// На тёмном фоне та же прозрачность почти не видна
const plateColor = (theme, opacity) => alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 2 * opacity : opacity);

export const CAPTION_SX = { fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 };

// Значение с подписью сверху для строк со значениями. onClick — его можно изменить на месте: цветная плашка со
// стрелкой, на бумаге их нет. isName — не число, а название: обычным шрифтом, и не влезшее
// обрезается (числа — никогда). Тесная строка сужает плашки и шрифт переменными --plate (поле слева и справа; промежуток между
// плашками нужен больше двух полей) и --figure-size
export default function Figure({ label, value, onClick, isOpen, className, title, isName }) {
    // в строке значения стоят на одной линии, даже если подпись у одних в две строки
    const boxSx = { minWidth: isName ? 0 : "auto", alignSelf: "flex-end", py: "3px" };
    const content = (
        <>
            {/* в тесной строке переносится единица: «Ширина, / мм» */}
            <Typography sx={{ ...CAPTION_SX, textAlign: "left" }}>{label}</Typography>
            <Typography component="div" sx={{ ...(!isName && NUMERIC_SX), fontSize: "var(--figure-size, 0.875rem)", fontWeight: 700, lineHeight: 1.3, color: "text.primary", display: "flex", alignItems: "center", maxWidth: "100%" }}>
                <Box component="span" sx={{ whiteSpace: "nowrap", ...(isName && { overflow: "hidden", textOverflow: "ellipsis" }) }}>{value}</Box>
                {onClick && <ArrowDropDownIcon className="no-print" sx={{ fontSize: "1.1rem", color: "primary.main", flexShrink: 0 }} />}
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
            sx={(theme) => ({
                ...boxSx,
                alignSelf: "stretch", flexDirection: "column", justifyContent: "flex-end", alignItems: "flex-start", zIndex: 1, [TOUCH]: { minHeight: TOUCH_SIZE },
                // поля плашки — за счёт промежутков: текст стоит в одну линию с соседними строками
                px: "var(--plate, 6px)", mx: "calc(-1 * var(--plate, 6px))", borderRadius: 1,
                "@media screen": {
                    bgcolor: plateColor(theme, 0.08),
                    "&:hover": { bgcolor: plateColor(theme, 0.13) },
                    "&[aria-expanded=true]": { bgcolor: plateColor(theme, 0.2) }
                }
            })}
        >
            {content}
        </ButtonBase>
    );
}
