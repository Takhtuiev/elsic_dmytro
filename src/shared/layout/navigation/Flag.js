// Флажок языка рисунком: эмодзи-флаги Windows показывает буквами
import React, { useId } from "react";
import { Box } from "@mui/material";

const DRAWINGS = {
    de: () => (
        <>
            <path d="M0 0h60v40H0z" fill="#000" />
            <path d="M0 13.33h60V40H0z" fill="#D00" />
            <path d="M0 26.67h60V40H0z" fill="#FFCE00" />
        </>
    ),
    uk: () => (
        <>
            <path d="M0 0h60v20H0z" fill="#0057B7" />
            <path d="M0 20h60v20H0z" fill="#FFD700" />
        </>
    ),
    // английский — британский флаг; красные диагонали сдвинуты к одному краю белых, поэтому обрезка по четвертям
    en: (id) => (
        <>
            <clipPath id={id}><path d="M30 20h30v20zv20H0zH0V0zV0h30z" /></clipPath>
            <path d="M0 0h60v40H0z" fill="#012169" />
            <path d="M0 0l60 40M60 0L0 40" stroke="#FFF" strokeWidth="8" />
            <path d="M0 0l60 40M60 0L0 40" clipPath={`url(#${id})`} stroke="#C8102E" strokeWidth="5" />
            <path d="M30 0v40M0 20h60" stroke="#FFF" strokeWidth="13" />
            <path d="M30 0v40M0 20h60" stroke="#C8102E" strokeWidth="8" />
        </>
    )
};

export default function Flag({ language }) {
    const id = `flag-${useId().replace(/\W/g, "")}`;
    return (
        <Box
            component="svg"
            viewBox="0 0 60 40"
            aria-hidden
            sx={{ width: 21, height: 14, flexShrink: 0, borderRadius: "2px", boxShadow: (theme) => `0 0 0 1px ${theme.palette.divider}` }}
        >
            {DRAWINGS[language]?.(id)}
        </Box>
    );
}
