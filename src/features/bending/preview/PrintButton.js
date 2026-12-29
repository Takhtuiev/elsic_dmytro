// Печать расчёта на одну страницу: кнопка и Ctrl+P (на Mac — Cmd+P) печатают одинаково
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, Tooltip } from "@mui/material";
import PrintIcon from "@mui/icons-material/Print";
import { TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { useColorMode } from "../../../shared/theme/ColorModeProvider";
import { printOnePage } from "./printFit";

// Буква P: в нелатинской раскладке — та же клавиша
const isPrintShortcut = (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey
    && (e.key.toLowerCase() === "p" || (e.code === "KeyP" && !/^[a-z]$/i.test(e.key)));

export default function PrintButton() {
    const { t } = useTranslation();
    const { holdLight } = useColorMode();

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!isPrintShortcut(e)) return;
            e.preventDefault();
            if (!e.repeat) printOnePage(holdLight);
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [holdLight]);

    return (
        <Tooltip title={t("view.printHint")}>
            <IconButton className="no-print" size="small" aria-label={t("view.print")} onClick={() => printOnePage(holdLight)} sx={{ [TOUCH]: { width: TOUCH_SIZE, height: TOUCH_SIZE } }}>
                <PrintIcon fontSize="small" />
            </IconButton>
        </Tooltip>
    );
}
