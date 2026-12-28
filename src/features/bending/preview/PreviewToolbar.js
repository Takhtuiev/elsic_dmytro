import React from "react";
import { useTranslation } from "react-i18next";
import { Box, Divider, IconButton, Slider, Tooltip, Typography } from "@mui/material";
import FlipIcon from "@mui/icons-material/Flip";
import PrintIcon from "@mui/icons-material/Print";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import { NUMERIC_SX, TOUCH, TOUCH_SIZE } from "../ui/uiKit";
import { printOnePage } from "./printFit";
import { useColorMode } from "../../../shared/theme/ColorModeProvider";

// Угол в пределах −180…180°: в виде гиба поворот считается без ограничения (например, −360°)
const viewAngle = (value) => {
    const v = ((Math.round(Number(value) || 0) + 180) % 360 + 360) % 360 - 180;
    return v === -180 ? 180 : v;
};
const formatAngle = (value) => {
    const v = viewAngle(value);
    return `${v > 0 ? "+" : ""}${v}°`;
};

// Панель вида: поворот (с числовым значением), сброс, зеркало, печать.
// Пока выбран гиб, вид задаётся гибом — поворот и зеркало недоступны.
const PreviewToolbar = React.memo(({
    rotation,
    bendIndex,
    mirrored,
    onRotationChange,
    onRotationCommitted,
    onMirror
}) => {
    const { t } = useTranslation();
    const locked = bendIndex >= 0;
    const { holdLight } = useColorMode();

    return (
        <Box
            className="bending-preview-toolbar"
            sx={{
                px: 1.25,
                minHeight: 40,
                display: "flex",
                alignItems: "center",
                gap: { xs: 0.5, sm: 1 },
                flexShrink: 0,
                borderBottom: "1px solid",
                borderColor: "divider",
                [TOUCH]: { "& .MuiIconButton-root": { width: TOUCH_SIZE, height: TOUCH_SIZE } }
            }}
        >
            {/* на самых узких экранах места хватает только ползунку и кнопкам */}
            <Typography noWrap sx={{ flexShrink: 0, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "text.secondary", "@media (max-width: 22rem)": { display: "none" } }}>
                {locked ? t("view.bend", { n: bendIndex + 1 }) : t("view.rotation")}
            </Typography>

            <Slider
                value={Math.abs(Number(rotation) || 0) > 180 ? viewAngle(rotation) : Number(rotation) || 0}
                min={-180}
                max={180}
                step={1}
                size="small"
                disabled={locked}
                aria-label={t("view.profileRotation")}
                onChange={(_, value) => onRotationChange(value)}
                onChangeCommitted={(_, value) => onRotationCommitted(value)}
                sx={{
                    flex: 1,
                    minWidth: 60,
                    mx: 0.5,
                    color: "text.secondary",
                    "& .MuiSlider-thumb": { width: 12, height: 12 },
                    "& .MuiSlider-rail": { opacity: 0.25 }
                }}
            />

            <Typography sx={{ ...NUMERIC_SX, fontSize: "0.8rem", minWidth: 44, textAlign: "right", color: locked ? "text.disabled" : "text.primary" }}>
                {formatAngle(rotation)}
            </Typography>

            <Tooltip title={t("view.resetRotation")}>
                <span>
                    <IconButton
                        size="small"
                        aria-label={t("view.resetRotation")}
                        disabled={locked || !Number(rotation)}
                        onClick={() => onRotationCommitted(0)}
                    >
                        <RestartAltIcon fontSize="small" />
                    </IconButton>
                </span>
            </Tooltip>

            <Tooltip title={mirrored ? t("view.mirrored") : t("view.mirror")}>
                <span>
                    <IconButton
                        size="small"
                        aria-label={t("view.mirror")}
                        aria-pressed={mirrored}
                        disabled={locked}
                        onClick={onMirror}
                        color={mirrored ? "primary" : "default"}
                    >
                        <FlipIcon fontSize="small" sx={{ transform: mirrored ? "scaleX(-1)" : "none" }} />
                    </IconButton>
                </span>
            </Tooltip>

            <Divider orientation="vertical" flexItem sx={{ my: 1 }} />

            <Tooltip title={t("view.printHint")}>
                <IconButton size="small" aria-label={t("view.print")} onClick={() => printOnePage(holdLight)}>
                    <PrintIcon fontSize="small" />
                </IconButton>
            </Tooltip>
        </Box>
    );
});

PreviewToolbar.displayName = "PreviewToolbar";
export default PreviewToolbar;
