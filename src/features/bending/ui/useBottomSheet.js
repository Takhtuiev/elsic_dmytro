import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "@mui/material/styles";

// Узкий экран: ввод — в панели, которая выезжает снизу поверх страницы. Страница под ней не закрыта и листается:
// видно, как правка меняет чертёж и результаты. Панель закрывается кнопкой или сдвигом вниз за её верхнюю строку.
//
// Клавиатура: у одних браузеров она сжимает страницу, у других закрывает её низ. Видимая часть экрана — по
// visualViewport: --covered — сколько закрыто снизу, --visible-height — сколько видно (стили панели)

// Числа — как в Android (ViewConfiguration, ViewPager): сдвиг, с которого касание уже движение; скорость броска
// и окно, по которому она меряется
const SLOP_PX = 8;
const FLING_PX_PER_S = 400;
const VELOCITY_WINDOW_MS = 100;

const shift = (px) => `translateY(${px}px)`;

export default function useBottomSheet() {
    const theme = useTheme();
    const sheetRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const closing = useRef(false);
    const drag = useRef(null);

    const slide = useCallback((from, to) => {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        return sheetRef.current.animate([{ transform: shift(from) }, { transform: shift(to) }], {
            duration: still ? 0 : theme.transitions.duration.shorter,
            easing: theme.transitions.easing.easeOut,
            fill: "forwards"
        });
    }, [theme]);

    const open = useCallback(() => setIsOpen(true), []);

    // from — насколько панель уже сдвинута пальцем
    const close = useCallback((from = 0) => {
        const sheet = sheetRef.current;
        if (!sheet || closing.current) return;
        closing.current = true;
        if (sheet.contains(document.activeElement)) document.activeElement.blur(); // убрать клавиатуру
        const animation = slide(from, sheet.offsetHeight);
        animation.finished.then(() => {
            closing.current = false;
            if (!sheetRef.current) return; // страницу уже закрыли
            flushSync(() => setIsOpen(false));
            sheet.style.transform = "";
            animation.cancel();
        });
    }, [slide]);

    useLayoutEffect(() => {
        if (!isOpen) return undefined;
        const sheet = sheetRef.current;
        const animation = slide(sheet.offsetHeight, 0);
        animation.finished.then(() => animation.cancel(), () => {});

        const visible = window.visualViewport;
        if (!visible) return () => animation.cancel();
        const fit = () => {
            // увеличенную пальцами страницу панель не догоняет
            if (visible.scale > 1.01) return;
            const covered = document.documentElement.clientHeight - visible.offsetTop - visible.height;
            sheet.style.setProperty("--covered", `${Math.max(0, covered)}px`);
            sheet.style.setProperty("--visible-height", `${visible.height}px`);
        };
        // появилась клавиатура — панель стала ниже, а поле с курсором остаётся на виду
        const resize = () => {
            fit();
            if (sheet.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: "nearest" });
        };
        fit();
        visible.addEventListener("resize", resize);
        visible.addEventListener("scroll", fit);
        return () => {
            animation.cancel();
            visible.removeEventListener("resize", resize);
            visible.removeEventListener("scroll", fit);
        };
    }, [isOpen, slide]);

    useEffect(() => {
        if (!isOpen) return undefined;
        // открытое поверх панели окно или меню закрывается первым и событие забирает себе
        const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".MuiModal-root")) close(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, close]);

    // Верхняя строка: панель идёт за пальцем вниз; бросок или больше половины высоты — закрыть
    const end = (e, cancelled) => {
        const d = drag.current;
        drag.current = null;
        if (!d?.moving) return;
        const first = d.trail.find((p) => e.timeStamp - p.time <= VELOCITY_WINDOW_MS);
        const speed = first && e.timeStamp > first.time ? (1000 * (e.clientY - first.y)) / (e.timeStamp - first.time) : 0;
        const sheet = sheetRef.current;
        const flung = Math.abs(speed) >= FLING_PX_PER_S;
        if (!cancelled && (flung ? speed > 0 : d.dy > sheet.offsetHeight / 2)) {
            close(d.dy);
        } else {
            sheet.style.transform = "";
            const animation = slide(d.dy, 0);
            animation.finished.then(() => animation.cancel(), () => {});
        }
    };
    const handleProps = {
        onPointerDown: (e) => {
            if (e.isPrimary && !closing.current) drag.current = { y: e.clientY, dy: 0, moving: false, trail: [{ y: e.clientY, time: e.timeStamp }] };
        },
        onPointerMove: (e) => {
            const d = drag.current;
            if (!d || !e.isPrimary) return;
            d.trail.push({ y: e.clientY, time: e.timeStamp });
            if (!d.moving) {
                if (Math.abs(e.clientY - d.y) < SLOP_PX) return;
                d.moving = true;
                d.y = e.clientY; // панель пойдёт отсюда — без скачка
                e.currentTarget.setPointerCapture(e.pointerId); // дальше это движение, а не нажатие кнопки
            }
            d.dy = Math.max(0, e.clientY - d.y);
            sheetRef.current.style.transform = shift(d.dy);
        },
        onPointerUp: (e) => end(e, false),
        onPointerCancel: (e) => end(e, true)
    };

    return { sheetRef, isOpen, open, close, handleProps };
}
