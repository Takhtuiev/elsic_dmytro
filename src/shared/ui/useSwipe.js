import { useEffect, useRef } from "react";

// Что считать свайпом — как при листании страниц в Android (ViewPager): путь, скорость, наклон к горизонтали.
// Скорость — средняя за весь жест: медленное ведение пальцем остаётся чтению значений на графике и
// выделению текста
const MIN_DISTANCE_PX = 25;
const MIN_SPEED_PX_PER_S = 400;
const MAX_SLOPE = 0.5;

// Какие направления внутри container уже заняты: ползунок (touch-action: none) забирает любой жест, блок с
// прокруткой вбок — пока ему есть куда листать
function busyDirections(target, container) {
    const busy = { left: false, right: false };
    for (let el = target; el && el !== container; el = el.parentElement) {
        const style = window.getComputedStyle(el);
        if (style.touchAction === "none") return { left: true, right: true };
        if (el.scrollWidth > el.clientWidth && ["auto", "scroll"].includes(style.overflowX)) {
            // положение прокрутки бывает дробным
            busy.left = busy.left || el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
            busy.right = busy.right || el.scrollLeft > 0;
        }
    }
    return busy;
}

// Свайп одним пальцем внутри ref: onSwipe("left" | "right") — куда двигался палец. Слушатели стоят на самом
// элементе, поэтому жесты в открытых из него окнах и меню сюда не попадают
export default function useSwipe(ref, onSwipe) {
    const handler = useRef(onSwipe);
    useEffect(() => { handler.current = onSwipe; });

    useEffect(() => {
        const container = ref.current;
        if (!container) return undefined;
        let start = null;
        const cancel = () => { start = null; };
        const onStart = (e) => {
            // два пальца — масштаб; увеличенную страницу палец двигает; в поле с курсором — выделяет текст
            const zoomed = window.visualViewport?.scale > 1;
            const editing = e.target === document.activeElement && e.target.matches("input, textarea");
            if (e.touches.length > 1 || zoomed || editing) return cancel();
            const { clientX, clientY } = e.touches[0];
            start = { x: clientX, y: clientY, time: e.timeStamp, busy: busyDirections(e.target, container) };
        };
        const onEnd = (e) => {
            if (!start) return;
            const { x, y, time, busy } = start;
            cancel();
            const { clientX, clientY } = e.changedTouches[0];
            const distance = Math.abs(clientX - x);
            const direction = clientX < x ? "left" : "right";
            const seconds = (e.timeStamp - time) / 1000;
            if (distance < MIN_DISTANCE_PX || distance < MIN_SPEED_PX_PER_S * seconds) return;
            if (Math.abs(clientY - y) > MAX_SLOPE * distance || busy[direction]) return;
            handler.current(direction);
        };
        container.addEventListener("touchstart", onStart, { passive: true });
        container.addEventListener("touchend", onEnd, { passive: true });
        container.addEventListener("touchcancel", cancel, { passive: true });
        return () => {
            container.removeEventListener("touchstart", onStart);
            container.removeEventListener("touchend", onEnd);
            container.removeEventListener("touchcancel", cancel);
        };
    }, [ref]);
}
