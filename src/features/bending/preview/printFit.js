// Печать расчёта на одну страницу: панель печатается в той же ширине, что на экране
// (графики и таблицы не перестраиваются), и масштабируется целиком, чтобы влезть в лист.
// Исключение — телефон (см. ниже).
// Размер листа и поля совпадают с @page в src/index.css (A4, поля 10 мм).

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 10;
// Запас на округление высот строк при печати, доля страницы
const FIT_RESERVE = 0.02;

// На узком экране (телефон) панель в экранной ширине — узкая высокая колонка: вписанная в лист по
// высоте, она печаталась узкой полоской слева. Перед печатью панель временно раскладывается в ширину
// настольного экрана (графики перерисовываются под неё), после печати — обратно
const PRINT_LAYOUT_WIDTH_PX = 1000;
// узкая — уже экрана телефона (граница sm в MUI); на компьютере печать как раньше: в экранной ширине
const NARROW_PANEL_PX = 600;
// Время на перерисовку графиков под новую ширину (ResizeObserver → кадр анимации → рендер React)
const RELAYOUT_WAIT_MS = 300;
// Мобильные браузеры могут сообщить о конце печати раньше, чем снимут страницу, — возврат с запасом
const RESTORE_DELAY_MS = 1000;

export function fitPrintToPage() {
    const root = document.documentElement;
    const preview = document.querySelector(".bend-preview");
    if (!preview) return;
    const drawing = preview.querySelector(".bend-preview-drawing");
    // Высота — без того, что не печатается (детали решения, служебные кнопки)
    const hidden = Array.from(preview.querySelectorAll(".no-print"));
    const saved = hidden.map((el) => el.style.display);
    hidden.forEach((el) => { el.style.display = "none"; });
    const width = preview.offsetWidth;
    const height = preview.scrollHeight;
    hidden.forEach((el, i) => { el.style.display = saved[i]; });
    if (!width || !height) return;
    const pageWidth = (PAGE_WIDTH_MM - 2 * PAGE_MARGIN_MM) * MM_TO_PX;
    const pageHeight = (PAGE_HEIGHT_MM - 2 * PAGE_MARGIN_MM) * MM_TO_PX;
    // узкая панель (печать из меню браузера на телефоне, без раскладки в ширину) — по ширине листа,
    // на нескольких страницах: вписанная по высоте, она была бы узкой полоской
    const narrow = width < NARROW_PANEL_PX;
    const zoom = (narrow ? pageWidth / width : Math.min(pageWidth / width, pageHeight / height)) * (1 - FIT_RESERVE);
    root.style.setProperty("--print-width", `${width}px`);
    root.style.setProperty("--print-zoom", String(zoom));
    if (drawing) root.style.setProperty("--print-drawing-height", `${drawing.offsetHeight}px`);
}

if (typeof window !== "undefined") {
    // Печать из меню браузера (Ctrl+P) тоже вписывается в страницу
    window.addEventListener("beforeprint", fitPrintToPage);
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function printOnePage() {
    const preview = document.querySelector(".bend-preview");
    if (preview && preview.offsetWidth > 0 && preview.offsetWidth < NARROW_PANEL_PX) {
        const saved = { width: preview.style.width, maxWidth: preview.style.maxWidth };
        preview.style.width = `${PRINT_LAYOUT_WIDTH_PX}px`;
        preview.style.maxWidth = "none";
        await nextFrame();
        await nextFrame();
        await wait(RELAYOUT_WAIT_MS);
        const restore = () => setTimeout(() => {
            preview.style.width = saved.width;
            preview.style.maxWidth = saved.maxWidth;
        }, RESTORE_DELAY_MS);
        window.addEventListener("afterprint", restore, { once: true });
    }
    fitPrintToPage();
    window.print();
}
