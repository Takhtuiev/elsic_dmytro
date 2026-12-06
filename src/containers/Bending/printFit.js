// Печать расчёта на одну страницу: панель печатается в той же ширине, что на экране
// (графики и таблицы не перестраиваются), и масштабируется целиком, чтобы влезть в лист.
// Размер листа и поля совпадают с @page в src/index.css (A4, поля 10 мм).

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 10;
// Запас на округление высот строк при печати, доля страницы
const FIT_RESERVE = 0.02;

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
    const zoom = Math.min(pageWidth / width, pageHeight / height) * (1 - FIT_RESERVE);
    root.style.setProperty("--print-width", `${width}px`);
    root.style.setProperty("--print-zoom", String(zoom));
    if (drawing) root.style.setProperty("--print-drawing-height", `${drawing.offsetHeight}px`);
}

if (typeof window !== "undefined") {
    // Печать из меню браузера (Ctrl+P) тоже вписывается в страницу
    window.addEventListener("beforeprint", fitPrintToPage);
}

export function printOnePage() {
    fitPrintToPage();
    window.print();
}
