import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "@mui/material/styles";

// Блок, который плавно раскрывается и сворачивается по высоте.
// anchorRef — то, что стоит над ним и должно остаться на виду, когда блок сворачивают, пролистав его вниз.
// Свёрнутый блок: высота 0 и visibility: hidden — курсор и Tab в него не попадают
export default function useFold(anchorRef) {
    const theme = useTheme();
    const [isOpen, setIsOpen] = useState(false);
    const foldRef = useRef(null);

    const fold = useCallback((open) => {
        const block = foldRef.current;
        const content = block.firstElementChild;
        const from = block.offsetHeight; // если предыдущее движение не закончилось — с того места, где оно сейчас
        flushSync(() => setIsOpen(open));
        [block, content].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));

        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const timing = { duration: still ? 0 : theme.transitions.duration.standard, easing: theme.transitions.easing.easeInOut };
        // Сворачивают, пролистав вниз: страница сразу встаёт на место, а содержимое сдвигается вверх на столько же —
        // на экране ничего не прыгает, и дальше уменьшается только высота
        const scrolled = open ? 0 : Math.min(from, Math.max(0, -anchorRef.current.getBoundingClientRect().top));
        if (scrolled > 0) {
            anchorRef.current.scrollIntoView({ behavior: "instant" });
            const shift = { transform: `translateY(${-scrolled}px)` };
            content.animate([shift, shift], timing);
        }
        block.animate([
            { height: `${from - scrolled}px`, visibility: "visible" },
            { height: `${open ? content.offsetHeight : 0}px`, visibility: "visible" }
        ], timing);
    }, [anchorRef, theme]);

    const foldSx = { height: isOpen ? "auto" : 0, visibility: isOpen ? "visible" : "hidden", overflow: "clip" };
    return { isOpen, fold, foldRef, foldSx };
}
