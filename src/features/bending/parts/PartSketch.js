// Значок детали в списке: сечение профиля в масштабе, в сохранённой ориентации (поворот, зеркало)
import React, { useMemo } from "react";
import buildProfileGeometry from "../geometry/BuildProfileGeometry";

const PADDING_PX = 2;

// Как в основном виде: сначала зеркало по x, затем поворот
const orient = (part) => {
    const rot = (Number(part.rotation) || 0) * Math.PI / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return (p) => {
        const x = part.mirrored ? -p.x : p.x;
        return { x: x * cos - p.y * sin, y: x * sin + p.y * cos };
    };
};

export default function PartSketch({ part, width, height }) {
    const sketch = useMemo(() => {
        const geometry = buildProfileGeometry(part);
        if (geometry.sideA.length < 2) return null;
        const points = [...geometry.sideA, ...[...geometry.sideB].reverse()].map(orient(part));
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        // миллиметров на пиксель: деталь целиком внутри значка с полями
        const pad = PADDING_PX * Math.max((maxX - minX) / (width - 2 * PADDING_PX), (maxY - minY) / (height - 2 * PADDING_PX));
        return {
            outline: points.map((p) => `${p.x},${p.y}`).join(" "),
            viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`
        };
    }, [part, width, height]);

    return (
        <svg viewBox={sketch?.viewBox} width={width} height={height} style={{ display: "block", flexShrink: 0 }} aria-hidden>
            {sketch && (
                <polygon points={sketch.outline} fill="currentColor" fillOpacity={0.35} stroke="currentColor" strokeWidth={1} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            )}
        </svg>
    );
}
