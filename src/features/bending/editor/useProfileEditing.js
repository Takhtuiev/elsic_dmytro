// Правка детали: размеры, гибы и вид. Общее для страницы расчёта и окна детали: setState меняет деталь
// { geometry, view, machine, … } — на странице состояние расчёта, в окне черновик.
// view: поворот и зеркало; bendIndex ≥ 0 — открыт вид гиба, тогда general — поворот и зеркало до него
import { useCallback, useState } from "react";
import buildProfileGeometry from "../geometry/BuildProfileGeometry";
import { calculateBendView, getPreferredSide, getShelfVector } from "../geometry/profileViewMath";

export const INITIAL_VIEW = { rotation: 0, mirrored: false, bendIndex: -1, bendSide: "toEnd", general: null };

// Ориентация детали — общего вида: при открытом виде гиба он временный
export const generalOrientation = ({ general, rotation, mirrored }) => general ?? { rotation, mirrored };
export const generalView = (view) => ({ ...INITIAL_VIEW, ...generalOrientation(view) });

// Деталь для построения профиля и чертежа
export const profileOf = (state) => ({
    ...state,
    ...state.geometry,
    kFactor: state.machine?.kFactor,
    rTool: state.machine?.rTool
});
const profileGeometryOf = (state) => buildProfileGeometry(profileOf(state));

const setByPath = (object, path, value) => {
    const result = Array.isArray(object) ? [...object] : { ...object };
    let current = result;
    for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        current[key] = Array.isArray(current[key]) ? [...current[key]] : { ...current[key] };
        current = current[key];
    }
    current[path[path.length - 1]] = value;
    return result;
};

const normalizeAngle = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const angleDistance = (a, b) => Math.abs(normalizeAngle(a - b));

export default function useProfileEditing(setState) {
    // Полка, поставленная вертикально; сбрасывается, когда поворот или гибы меняют иначе
    const [verticalShelfIndex, setVerticalShelfIndex] = useState(null);

    // Изменение геометрии. Читает вид из prev — без устаревших значений из замыкания.
    const updateGeometry = useCallback((changes) => {
        setState((prev) => {
            if (!changes.path) {
                return { ...prev, geometry: { ...prev.geometry, ...changes } };
            }

            const [collection, index, field] = changes.path;
            const nextGeometry = setByPath(prev.geometry, changes.path, changes.value);
            let nextView = prev.view;

            // Угол/направление гиба до выбранного вида меняют ориентацию — пересчитать вид
            const { bendIndex: selected, bendSide: side } = prev.view;
            const selectedShelfIndex = side === "fromStart" ? selected : selected + 1;
            if (
                selected >= 0 &&
                collection === "bends" &&
                (field === "angle" || field === "direction") &&
                index <= selectedShelfIndex
            ) {
                const built = profileGeometryOf({ ...prev, geometry: nextGeometry });
                nextView = {
                    ...prev.view,
                    ...calculateBendView(built, selected, side, prev.view.mirrored, prev.view.rotation)
                };
            }

            return { ...prev, geometry: nextGeometry, view: nextView };
        });
    }, [setState]);

    // Выбор гиба: первый клик — вид гиба с предпочтительной стороны, второй — другая
    // сторона, третий — закрыть вид и вернуть прежний поворот
    const selectBend = useCallback((index) => {
        setState((prev) => {
            const { view } = prev;
            const preferredSide = getPreferredSide(prev.geometry.shelves, index);
            const isOpen = view.bendIndex === index;
            if (isOpen && view.bendSide !== preferredSide) return { ...prev, view: generalView(view) };

            const bendSide = !isOpen ? preferredSide : view.bendSide === "fromStart" ? "toEnd" : "fromStart";
            return {
                ...prev,
                view: {
                    ...view,
                    general: generalOrientation(view),
                    bendIndex: index,
                    bendSide,
                    ...calculateBendView(profileGeometryOf(prev), index, bendSide, view.mirrored, view.rotation)
                }
            };
        });
    }, [setState]);

    // Полка вертикально; повторный клик — переворот на 180°
    const makeShelfVertical = useCallback((index) => {
        setState((prev) => {
            const vector = getShelfVector(profileGeometryOf(prev), index);
            if (!vector) return prev;

            const dx = prev.view.mirrored ? -vector.x : vector.x;
            const rotation0 = ((-Math.PI / 2 - Math.atan2(vector.y, dx)) * 180) / Math.PI;
            const rotation180 = rotation0 + 180;
            const current = prev.view.rotation;
            const isVertical = angleDistance(current, rotation0) < 1 || angleDistance(current, rotation180) < 1;

            const next = isVertical
                ? (angleDistance(current, rotation0) < 1 ? rotation180 : rotation0)
                : (angleDistance(current, rotation0) <= angleDistance(current, rotation180) ? rotation0 : rotation180);

            return { ...prev, view: { ...prev.view, rotation: normalizeAngle(next) } };
        });
        setVerticalShelfIndex(index);
    }, [setState]);

    const rotate = useCallback((value) => {
        setState((prev) => ({ ...prev, view: { ...prev.view, rotation: Number(value) } }));
        setVerticalShelfIndex(null);
    }, [setState]);

    const mirror = useCallback(() => {
        setState((prev) => ({
            ...prev,
            view: { ...prev.view, mirrored: !prev.view.mirrored, rotation: -prev.view.rotation }
        }));
    }, [setState]);

    const addBend = useCallback(() => {
        setState((prev) => ({
            ...prev,
            geometry: {
                ...prev.geometry,
                shelves: [...prev.geometry.shelves, { length: 50, side: "right" }],
                bends: [...prev.geometry.bends, { angle: 90, direction: "right" }]
            }
        }));
    }, [setState]);

    const removeBend = useCallback((index) => {
        setState((prev) => {
            const selected = prev.view.bendIndex;
            return {
                ...prev,
                geometry: {
                    ...prev.geometry,
                    bends: prev.geometry.bends.filter((_, i) => i !== index),
                    shelves: prev.geometry.shelves.filter((_, i) => i !== index + 1)
                },
                view: selected === index ? generalView(prev.view) : { ...prev.view, bendIndex: selected > index ? selected - 1 : selected }
            };
        });
        setVerticalShelfIndex(null);
    }, [setState]);

    return { updateGeometry, selectBend, makeShelfVertical, verticalShelfIndex, rotate, mirror, addBend, removeBend };
}
