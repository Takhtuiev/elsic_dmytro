// Схема профиля детали: сечение в масштабе (та же геометрия, что в основном виде) и длины полок
// со стороны размера. Для окна выбора детали — понять форму с первого взгляда.
// Подписи и поля — постоянного размера в пикселях, поэтому масштаб считается по реальной ширине блока
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Box } from "@mui/material";
import buildProfileGeometry from "../geometry/BuildProfileGeometry";

const FONT_PX = 11;
const PAD_PX = 24;
const CHAR_EM = 0.62;   // ширина цифры моноширинного шрифта в долях кегля

const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export default function PartSketch({ part, height = 150 }) {
    const boxRef = useRef(null);
    const [width, setWidth] = useState(400);

    useEffect(() => {
        const el = boxRef.current;
        if (!el || typeof ResizeObserver === "undefined") return undefined;
        const observer = new ResizeObserver(([entry]) => {
            const w = Math.round(entry.contentRect.width);
            if (w > 0) setWidth(w);
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const sketch = useMemo(() => {
        if (!part?.shelves?.length) return null;
        const { sideA, sideB, shelvesData } = buildProfileGeometry(part);
        if (sideA.length < 2) return null;
        const points = [...sideA, ...sideB];
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        // Пикселей на миллиметр: деталь целиком внутри блока с полями
        const scale = Math.min((width - 2 * PAD_PX) / Math.max(maxX - minX, 1e-6), (height - 2 * PAD_PX) / Math.max(maxY - minY, 1e-6));
        const font = FONT_PX / scale;
        const pad = PAD_PX / scale;

        // Подпись полки: середина её стороны размера, отодвинутая от материала на полразмера текста
        const labels = shelvesData.map((s, i) => {
            const own = s.isTop ? sideA : sideB;
            const other = s.isTop ? sideB : sideA;
            const mid = { x: (own[i].x + own[i + 1].x) / 2, y: (own[i].y + own[i + 1].y) / 2 };
            const opp = { x: (other[i].x + other[i + 1].x) / 2, y: (other[i].y + other[i + 1].y) / 2 };
            let nx = mid.x - opp.x;
            let ny = mid.y - opp.y;
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny /= len;
            const text = fmt(s.length);
            const offset = font * 0.5 + Math.abs(nx) * (CHAR_EM * font * text.length) / 2 + Math.abs(ny) * font * 0.6;
            return { key: i, x: mid.x + nx * offset, y: mid.y + ny * offset, text };
        });

        return {
            outline: [...sideA, ...[...sideB].reverse()].map((p) => `${p.x},${p.y}`).join(" "),
            viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
            labels,
            font
        };
    }, [part, width, height]);

    return (
        <Box
            ref={boxRef}
            sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, bgcolor: "action.hover", color: "primary.main", lineHeight: 0 }}
        >
            {sketch && (
                <svg viewBox={sketch.viewBox} width="100%" height={height} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Part profile">
                    <polygon
                        points={sketch.outline}
                        fill="currentColor"
                        fillOpacity={0.18}
                        stroke="currentColor"
                        strokeWidth={1.5}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                    />
                    {sketch.labels.map((l) => (
                        <text
                            key={l.key}
                            x={l.x}
                            y={l.y}
                            fontSize={sketch.font}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill="currentColor"
                            style={{ fontFamily: "monospace", fontWeight: 600 }}
                        >
                            {l.text}
                        </text>
                    ))}
                </svg>
            )}
        </Box>
    );
}
