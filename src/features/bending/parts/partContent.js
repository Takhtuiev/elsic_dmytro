// Содержимое детали для сохранения и сравнения; имя для копии
import { generalOrientation } from "../editor/useProfileEditing";

// Деталь в базе — геометрия (толщина, ширина, полки, гибы), материал и ориентация общего вида: числа — числами, без
// служебных полей
const contentOf = (name, geometry, materialId, orientation) => ({
    name: (name ?? "").trim(),
    thickness: Number(geometry.thickness),
    width: Number(geometry.width),
    shelves: geometry.shelves.map((s) => ({ length: Number(s.length), side: s.side })),
    bends: geometry.bends.map((b) => ({ angle: Number(b.angle), direction: b.direction })),
    materialId: materialId ?? null,
    rotation: Number(orientation.rotation) || 0,
    mirrored: Boolean(orientation.mirrored)
});

export const partContent = ({ name, geometry, material, view }) => contentOf(name, geometry, material?.id, generalOrientation(view));
export const savedContent = (part) => contentOf(part.name, part, part.materialId, part);
export const sameContent = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// «Name (copy)», «Name (copy 2)» … на языке интерфейса — первое, которого ещё нет в списке деталей. Прежняя пометка
// снимается на любом из языков
const COPY_MARK = /\s*\((?:copy|Kopie|копія)(?: \d+)?\)$/i;
export const copyName = (t, name, taken) => {
    const base = (name || "").trim().replace(COPY_MARK, "") || t("part.fallbackName");
    const word = t("part.copy");
    const used = new Set(taken.map((n) => n.toLowerCase()));
    for (let i = 1; ; i++) {
        const candidate = i === 1 ? `${base} (${word})` : `${base} (${word} ${i})`;
        if (!used.has(candidate.toLowerCase())) return candidate;
    }
};
