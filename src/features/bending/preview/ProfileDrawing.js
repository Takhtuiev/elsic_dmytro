// Чертёж детали на фоне масштабной сетки. Один и тот же на странице расчёта и в окне детали.
// profile — деталь с геометрией и видом (view), geometry — построенный по ней профиль. onPressField(поле, текст размера) —
// нажали на размер; activeField — размер, который сейчас правят
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import BendProfileRender from "./BendProfileRender";
import { DrawingGrid, useDrawingGrid } from "./DrawingGrid";
import { prepareSvgLayers } from "./prepareSvgLayers";
import { validateProfile } from "../geometry/profileValidation";
import { TOUCH_SIZE } from "../ui/uiKit";
import Notice from "../ui/Notice";

// Узкий экран — нижний предел, компьютер — верхний. Своя высота — переменной --drawing-height у блока вокруг
export const DRAWING_HEIGHT = "clamp(220px, 42vw, 440px)";

// Размер, на который нажали: ближайший текст не дальше половины обычной кнопки; мышью — сам текст
function pressedLabel(drawing, { clientX, clientY, nativeEvent }) {
    let nearest = nativeEvent.pointerType === "mouse" ? 1 : TOUCH_SIZE / 2;
    let label = null;
    for (const text of drawing.querySelectorAll("text[data-field]")) {
        const box = text.getBoundingClientRect();
        const distance = Math.hypot(
            Math.max(box.left - clientX, 0, clientX - box.right),
            Math.max(box.top - clientY, 0, clientY - box.bottom)
        );
        if (distance < nearest) {
            nearest = distance;
            label = text;
        }
    }
    return label;
}

export default function ProfileDrawing({ profile, geometry, rotationPreview, activeField, onPressField }) {
    const { t } = useTranslation();
    const { palette } = useTheme();
    const containerRef = useRef(null);
    // null — блок чертежа ещё не измерен. Под другой размер чертёж не строится: масштаб и подписи зависят от
    // размера, и он мелькнул бы сначала одним, потом другим
    const [containerSize, setContainerSize] = useState(null);

    useLayoutEffect(() => {
        const node = containerRef.current;
        if (!node) return undefined;
        const resize = ({ width, height: blockHeight }) => {
            if (!width || !blockHeight) return;
            setContainerSize((prev) => (
                prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - blockHeight) < 1 ? prev : { width, height: blockHeight }
            ));
        };
        resize({ width: node.clientWidth, height: node.clientHeight }); // сразу, до первого показа на экране
        let frame = 0;
        const observer = new ResizeObserver((entries) => {
            const rect = entries?.[0]?.contentRect;
            if (!rect) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => resize(rect));
        });
        observer.observe(node);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, []);

    const validationError = useMemo(() => validateProfile(t, profile), [t, profile]);
    const view = profile?.view;

    const colors = useMemo(() => ({
        active: { line: palette.text.primary, fill: alpha(palette.text.primary, 0.1), annotation: alpha(palette.text.primary, 0.75) },
        ghost: { line: palette.text.disabled, fill: alpha(palette.text.disabled, 0.02), annotation: alpha(palette.text.disabled, 0.4) },
        blue: { line: palette.primary.main, fill: alpha(palette.primary.main, 0.08), annotation: palette.primary.main }
    }), [palette]);

    const svgData = useMemo(() => {
        if (!profile || validationError || !containerSize) return null;
        return prepareSvgLayers(profile, view, containerSize, geometry);
    }, [profile, validationError, view, containerSize, geometry]);

    const grid = useDrawingGrid(svgData, containerSize);

    const committedRotation = Number(view?.rotation ?? 0);
    const visualRotation = Number(rotationPreview ?? committedRotation) - committedRotation;
    const rotationCenter = useMemo(() => {
        const v = svgData?.viewBox?.split(/\s+/).map(Number);
        return v?.length === 4 ? { x: v[0] + v[2] / 2, y: v[1] + v[3] / 2 } : { x: 0, y: 0 };
    }, [svgData?.viewBox]);

    const layer = (data, color, props) => (
        <BendProfileRender data={data} strokeColor={color.line} fillColor={color.fill} annotationColor={color.annotation} haloColor={palette.background.paper} activeField={activeField} {...props} />
    );

    return (
        <Box
            ref={containerRef}
            className="bend-preview-drawing"
            onClick={(e) => {
                const label = pressedLabel(e.currentTarget, e);
                if (label) onPressField(label.dataset.field, label);
            }}
            sx={{ height: `var(--drawing-height, ${DRAWING_HEIGHT})`, width: "100%", minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}
        >
            {validationError && (
                <Box sx={{ maxWidth: 420, px: 2 }}>
                    <Notice type="warn">{validationError}</Notice>
                </Box>
            )}
            {svgData && (
                <svg className="bend-preview-svg" viewBox={svgData.viewBox} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ overflow: "visible" }}>
                    <DrawingGrid grid={grid} color={palette.text.primary} labelColor={palette.text.secondary} haloColor={palette.background.paper} />
                    <g transform={visualRotation ? `rotate(${visualRotation},${rotationCenter.x},${rotationCenter.y})` : undefined}>
                        {layer(svgData.activeData, colors.active, { activeColor: palette.primary.main })}
                        {layer(svgData.ghostData, colors.ghost, { activeColor: palette.primary.main, isGhost: true })}
                        {layer(svgData.blueData, colors.blue)}
                    </g>
                </svg>
            )}
        </Box>
    );
}
