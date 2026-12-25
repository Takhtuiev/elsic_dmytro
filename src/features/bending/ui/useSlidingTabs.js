import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "@mui/material/styles";
import useSwipe, { FLING_PX_PER_S } from "../../../shared/ui/useSwipe";

// Узкий экран: вкладки ввода и результатов под общим чертежом. Содержимое идёт за пальцем, отпустил — доезжает
// или возвращается; нажатие на вкладку — тот же переход без пальца.
//
// Чертёж стоит на месте. Пока он виден, соседняя вкладка открывается под ним; пролистан — на том месте, где её
// оставили: ушёл от графика к вводу, поменял, вернулся — тот же график. Соседняя вкладка едет сразу там, где
// окажется, поэтому в конце ничего не прыгает.
//
// Пока вкладки движутся, на странице стоит data-sliding (стили — SLIDING_SX): обе видны и вынуты из потока, а
// высота страницы закреплена
const TABS = ["input", "result"];
const DRAWING = ".bending-preview-paper"; // без потока результатов в нём остаётся только чертёж
const PANES = { input: ".bending-editor-paper", result: ".bend-preview-bottom" };
const GAP_PX = 8; // промежуток между вкладками в движении

export const SLIDING_SX = {
    position: "relative",
    alignContent: "start",
    overflowX: "clip",
    "& .bending-preview-paper, & .bending-preview-content": { overflow: "visible" },
    "& .bend-preview": { position: "relative", pb: 0 },
    "& .bending-editor-paper, & .bend-preview-bottom": { position: "absolute", left: 0, right: 0, zIndex: 1, willChange: "transform" },
    "& .bending-editor-paper": { display: "block", top: 0 },
    "& .bend-preview-bottom": { display: "flex", top: "100%", width: "auto", pb: 1.5, bgcolor: "background.paper", outline: "1px solid", outlineColor: "divider" },
    // палец листает, а не читает график
    "& .chart-hover": { display: "none" }
};

const shift = (x, y) => `translate(${x}px, ${y}px)`;

export default function useSlidingTabs(narrowQuery) {
    const theme = useTheme();
    const pageRef = useRef(null);
    const tabsRef = useRef(null);
    const [tab, setTab] = useState(TABS[0]);
    const scrolls = useRef({});
    const slide = useRef(null);

    const begin = (next) => {
        const page = pageRef.current;
        const [leaving, coming] = [tab, next].map((name) => page.querySelector(PANES[name]));
        const scroll = window.scrollY;
        const documentHeight = document.documentElement.scrollHeight;
        page.style.height = `${page.offsetHeight}px`;
        page.dataset.sliding = "";

        // прокрутка, с которой чертёж целиком уходит под строку вкладок; доли пикселя не в счёт
        const drawingEnd = scroll + page.querySelector(DRAWING).getBoundingClientRect().bottom - tabsRef.current.offsetHeight;
        const wanted = scroll < drawingEnd - 1 ? scroll : Math.max(drawingEnd, scrolls.current[next] ?? 0);
        // у более короткой вкладки до этого места может не долистаться
        const last = documentHeight - leaving.offsetHeight + coming.offsetHeight - window.innerHeight;
        const target = Math.max(0, Math.min(wanted, last));

        const side = Math.sign(TABS.indexOf(next) - TABS.indexOf(tab)); // 1 — новая вкладка справа
        const width = page.offsetWidth + GAP_PX;
        slide.current = {
            from: tab, next, side, width, scroll, target, dx: 0, elements: [leaving, coming],
            // палец ушёл на dx — сдвиги обеих вкладок
            shiftsAt: (dx) => [shift(dx, 0), shift(dx + side * width, scroll - target)]
        };
        move(0);
    };

    const move = (dx) => {
        const s = slide.current;
        s.dx = s.side > 0 ? Math.max(-s.width, Math.min(0, dx)) : Math.max(0, Math.min(s.width, dx));
        const shifts = s.shiftsAt(s.dx);
        s.elements.forEach((el, i) => { el.style.transform = shifts[i]; });
    };

    // Доехать до новой вкладки (done) или вернуться
    const settle = (done) => {
        const s = slide.current;
        const from = s.shiftsAt(s.dx);
        const to = s.shiftsAt(done ? -s.side * s.width : 0);
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const timing = { duration: still ? 0 : theme.transitions.duration.shorter, easing: theme.transitions.easing.easeOut, fill: "forwards" };
        s.animations = s.elements.map((el, i) => el.animate([{ transform: from[i] }, { transform: to[i] }], timing));
        if (done) {
            scrolls.current[s.from] = s.scroll;
            requestAnimationFrame(() => setTab(s.next)); // движение уже началось — перерисовка его не задержит
        }
        Promise.all(s.animations.map((a) => a.finished)).then(() => {
            const page = pageRef.current;
            if (!page) return; // страницу уже закрыли
            if (done) flushSync(() => setTab(s.next));
            delete page.dataset.sliding;
            page.style.height = "";
            s.elements.forEach((el) => { el.style.transform = ""; });
            s.animations.forEach((a) => a.cancel());
            if (done) window.scrollTo(0, s.target);
            slide.current = null;
        });
    };

    const openTab = (next) => {
        if (next === tab || slide.current) return;
        begin(next);
        settle(true);
    };

    useSwipe(pageRef, {
        onStart: (direction) => {
            const next = TABS[TABS.indexOf(tab) + (direction === "left" ? 1 : -1)];
            // на широком экране видно и то и другое, вкладок нет
            if (!next || slide.current || !window.matchMedia(narrowQuery).matches) return false;
            begin(next);
            return true;
        },
        onMove: move,
        onEnd: (velocity) => {
            const { side, width, dx } = slide.current;
            // бросок решает направлением, без броска — больше половины пути
            settle(Math.abs(velocity) >= FLING_PX_PER_S ? side * velocity < 0 : Math.abs(dx) > width / 2);
        }
    });

    return { tab, openTab, pageRef, tabsRef };
}
