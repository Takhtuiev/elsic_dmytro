import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "./uiKit";

export const CAPTION_SX = { fontSize: "0.7rem", color: "text.secondary", lineHeight: 1.2 };

// Число с подписью сверху для строк со значениями. onClick — значение можно изменить на месте: рядом стрелка,
// на бумаге её нет
export default function Figure({ label, value, onClick, isOpen, className, title }) {
    const content = (
        <>
            {/* в тесной строке переносится единица: «Ширина, / мм» */}
            <Typography sx={{ ...CAPTION_SX, textAlign: "left" }}>{label}</Typography>
            <Typography noWrap sx={{ ...NUMERIC_SX, fontSize: "0.875rem", fontWeight: 700, lineHeight: 1.3, color: "text.primary", display: "flex", alignItems: "center" }}>
                {value}
                {onClick && <ArrowDropDownIcon className="no-print" sx={{ fontSize: "1.1rem", color: "primary.main" }} />}
            </Typography>
        </>
    );
    if (!onClick) return <Box className={className} title={title}>{content}</Box>;
    return (
        <ButtonBase
            className={className}
            title={title}
            aria-haspopup="true"
            aria-expanded={Boolean(isOpen)}
            onClick={onClick}
            sx={{ alignSelf: "stretch", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", borderRadius: 1, zIndex: 1, [TOUCH]: { minHeight: TOUCH_SIZE } }}
        >
            {content}
        </ButtonBase>
    );
}
