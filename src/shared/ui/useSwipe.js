import { useEffect, useRef } from "react";

// Числа — как у листания страниц в Android (ViewConfiguration, ViewPager): сдвиг, с которого касание уже
// движение; наибольший наклон к горизонтали; скорость броска и окно, по которому она меряется
const SLOP_PX = 8;
const MAX_SLOPE = 0.5;
export const FLING_PX_PER_S = 400;
const VELOCITY_WINDOW_MS = 100;
// График по горизонтальному движению показывает значения: над ним листает только бросок, а если палец на
// графике уже столько времени — это чтение, как быстро он ни пошёл бы дальше
const READING_MS = 300;

// Кому внутри container горизонтальный жест нужен самому: left / right — направление занято (ползунок,
// touch-action: none, — оба; блок с прокруткой вбок — пока ему есть куда листать), reads — элемент следит за
// пальцем (график, touch-action: pan-y)
function horizontalUse(target, container) {
    const use = { left: false, right: false, reads: false };
    for (let el = target; el && el !== container; el = el.parentElement) {
        const { touchAction, overflowX } = window.getComputedStyle(el);
        if (touchAction === "none") return { left: true, right: true, reads: true };
        if (touchAction === "pan-y") use.reads = true;
        if (el.scrollWidth > el.clientWidth && ["auto", "scroll"].includes(overflowX)) {
            // положение прокрутки бывает дробным
            use.left = use.left || el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
            use.right = use.right || el.scrollLeft > 0;
        }
    }
    return use;
}

// Скорость пальца к моменту time, px/s: по его следу (точки { x, time }) за последние VELOCITY_WINDOW_MS
function speedAt(trail, x, time) {
    const first = trail.find((p) => time - p.time <= VELOCITY_WINDOW_MS);
    return first && time > first.time ? (1000 * (x - first.x)) / (time - first.time) : 0;
}

// Горизонтальный жест одним пальцем внутри ref:
// onStart("left" | "right") — палец пошёл в сторону; вернуть true, если жест принят;
// onMove(px) — сдвиг пальца с этого места;
// onEnd(px/s) — палец отпущен: его скорость (0 — остановился или жест прерван).
// Слушатели стоят на самом элементе, поэтому жесты в открытых из него окнах и меню сюда не попадают
export default function useSwipe(ref, handlers) {
    const latest = useRef(handlers);
    useEffect(() => { latest.current = handlers; });

    useEffect(() => {
        const container = ref.current;
        if (!container) return undefined;
        let touch = null;
        const finish = (velocity) => {
            const moving = touch?.moving;
            touch = null;
            if (moving) latest.current.onEnd(velocity);
        };
        const cancel = () => finish(0);
        const onStart = (e) => {
            // два пальца — масштаб; увеличенную страницу палец двигает; в поле с курсором — выделяет текст
            const zoomed = window.visualViewport?.scale > 1;
            const editing = e.target === document.activeElement && e.target.matches("input, textarea");
            if (e.touches.length > 1 || zoomed || editing) return cancel();
            const { clientX: x, clientY: y } = e.touches[0];
            touch = { x, y, time: e.timeStamp, use: horizontalUse(e.target, container), moving: false, trail: [{ x, time: e.timeStamp }] };
        };
        const onMove = (e) => {
            if (!touch) return;
            const { clientX: x, clientY: y } = e.touches[0];
            const { use, trail } = touch;
            const speed = Math.abs(speedAt(trail, x, e.timeStamp));
            trail.push({ x, time: e.timeStamp });
            if (!touch.moving) {
                const dx = x - touch.x;
                const dy = y - touch.y;
                if (Math.hypot(dx, dy) < SLOP_PX) return;
                const direction = dx < 0 ? "left" : "right";
                // событие не отменить — страница уже прокручивается
                const sideways = e.cancelable && Math.abs(dy) <= MAX_SLOPE * Math.abs(dx) && !use[direction];
                const reading = use.reads && e.timeStamp - touch.time > READING_MS;
                if (sideways && use.reads && !reading && speed < FLING_PX_PER_S) return; // ещё неясно
                if (!sideways || reading || !latest.current.onStart(direction)) {
                    touch = null;
                    return;
                }
                touch.moving = true;
                touch.x = x; // содержимое пойдёт отсюда — без скачка
            }
            e.preventDefault(); // пока листаем, страница не прокручивается
            latest.current.onMove(x - touch.x);
        };
        const onEnd = (e) => {
            if (touch) finish(speedAt(touch.trail, e.changedTouches[0].clientX, e.timeStamp));
        };
        container.addEventListener("touchstart", onStart, { passive: true });
        container.addEventListener("touchmove", onMove, { passive: false });
        container.addEventListener("touchend", onEnd, { passive: true });
        container.addEventListener("touchcancel", cancel, { passive: true });
        return () => {
            container.removeEventListener("touchstart", onStart);
            container.removeEventListener("touchmove", onMove);
            container.removeEventListener("touchend", onEnd);
            container.removeEventListener("touchcancel", cancel);
        };
    }, [ref]);
}
