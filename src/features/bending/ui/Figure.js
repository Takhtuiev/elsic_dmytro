import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "./uiKit";

export const CAPTION_SX = { fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 };

// Значение с подписью сверху для строк со значениями. onClick — его можно изменить на месте: рядом стрелка, на бумаге
// её нет. isName — не число, а название: обычным шрифтом, и не влезшее
// обрезается (числа — никогда)
export default function Figure({ label, value, onClick, isOpen, className, title, isName }) {
    const minWidthSx = { minWidth: isName ? 0 : "auto" };
    const content = (
        <>
            {/* в тесной строке переносится единица: «Ширина, / мм» */}
            <Typography sx={{ ...CAPTION_SX, textAlign: "left" }}>{label}</Typography>
            <Typography component="div" sx={{ ...(!isName && NUMERIC_SX), fontSize: "0.875rem", fontWeight: 700, lineHeight: 1.3, color: "text.primary", display: "flex", alignItems: "center", maxWidth: "100%" }}>
                <Box component="span" sx={{ whiteSpace: "nowrap", ...(isName && { overflow: "hidden", textOverflow: "ellipsis" }) }}>{value}</Box>
                {onClick && <ArrowDropDownIcon className="no-print" sx={{ fontSize: "1.1rem", color: "primary.main", flexShrink: 0 }} />}
            </Typography>
        </>
    );
    if (!onClick) return <Box className={className} title={title} sx={minWidthSx}>{content}</Box>;
    return (
        <ButtonBase
            className={className}
            title={title}
            aria-haspopup="true"
            aria-expanded={Boolean(isOpen)}
            onClick={onClick}
            sx={{ ...minWidthSx, alignSelf: "stretch", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", borderRadius: 1, zIndex: 1, [TOUCH]: { minHeight: TOUCH_SIZE } }}
        >
            {content}
        </ButtonBase>
    );
}
