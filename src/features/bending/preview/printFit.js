// Печать расчёта на одну страницу: панель печатается в той же ширине, что на экране
// (графики и таблицы не перестраиваются), и масштабируется целиком, чтобы влезть в лист.
// Кнопка печати в программе перед этим подгоняет панель под лист (см. printOnePage).
// Размер листа и поля совпадают с @page в src/index.css (A4, поля 10 мм).

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 10;
// Запас на округление высот строк при печати, доля страницы
const FIT_RESERVE = 0.02;

// На узком экране (телефон) панель в экранной ширине — узкая высокая колонка: вписанная в лист по
// высоте, она печаталась узкой полоской слева. Перед печатью панель временно раскладывается в ширину
// настольного экрана (графики перерисовываются под неё)
const PRINT_LAYOUT_WIDTH_PX = 1000;
// узкая — уже экрана телефона (граница sm в MUI)
const NARROW_PANEL_PX = 600;
// Время на перерисовку под новый размер (ResizeObserver → кадр анимации → рендер React)
const RELAYOUT_WAIT_MS = 300;
// Мобильные браузеры могут сообщить о конце печати раньше, чем снимут страницу, — возврат с запасом
const RESTORE_DELAY_MS = 1000;

const pageWidthPx = () => (PAGE_WIDTH_MM - 2 * PAGE_MARGIN_MM) * MM_TO_PX;
const pageHeightPx = () => (PAGE_HEIGHT_MM - 2 * PAGE_MARGIN_MM) * MM_TO_PX;

// Ширина и высота панели без того, что не печатается (детали решения, служебные кнопки)
function measurePrinted(preview) {
    const hidden = Array.from(preview.querySelectorAll(".no-print"));
    const saved = hidden.map((el) => el.style.display);
    hidden.forEach((el) => { el.style.display = "none"; });
    const size = { width: preview.offsetWidth, height: preview.scrollHeight };
    hidden.forEach((el, i) => { el.style.display = saved[i]; });
    return size;
}

export function fitPrintToPage() {
    const root = document.documentElement;
    const preview = document.querySelector(".bend-preview");
    if (!preview) return;
    const drawing = preview.querySelector(".bend-preview-drawing");
    const { width, height } = measurePrinted(preview);
    if (!width || !height) return;
    const zoom = Math.min(pageWidthPx() / width, pageHeightPx() / height) * (1 - FIT_RESERVE);
    root.style.setProperty("--print-width", `${width}px`);
    root.style.setProperty("--print-zoom", String(zoom));
    if (drawing) root.style.setProperty("--print-drawing-height", `${drawing.offsetHeight}px`);
}

if (typeof window !== "undefined") {
    // Печать из меню браузера (Ctrl+P) тоже вписывается в страницу (без подгонки — её нельзя дождаться)
    window.addEventListener("beforeprint", fitPrintToPage);
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async () => { await nextFrame(); await nextFrame(); await wait(RELAYOUT_WAIT_MS); };

// Печать кнопкой: панель подгоняется под лист и перерисовывается, затем печать, после — как было.
// 1) телефон — раскладка в ширину настольного экрана;
// 2) лист заполняется до низа: если по ширине место есть, а внизу остаётся пусто, чертёж профиля
//    выше на эту разницу (профиль перерисовывается крупнее, насколько позволяет его ширина)
export async function printOnePage() {
    const preview = document.querySelector(".bend-preview");
    const restores = [];
    const setStyle = (el, props) => {
        const saved = Object.fromEntries(Object.keys(props).map((k) => [k, el.style[k]]));
        Object.assign(el.style, props);
        restores.push(() => Object.assign(el.style, saved));
    };
    if (preview) {
        if (preview.offsetWidth > 0 && preview.offsetWidth < NARROW_PANEL_PX) {
            setStyle(preview, { width: `${PRINT_LAYOUT_WIDTH_PX}px`, maxWidth: "none" });
            await settle();
        }
        const drawing = preview.querySelector(".bend-preview-drawing");
        const { width, height } = measurePrinted(preview);
        if (drawing && width > 0 && height > 0) {
            // высота панели, при которой она по ширине и по высоте ровно занимает лист
            const fullHeight = (pageHeightPx() * width) / pageWidthPx();
            const extra = Math.floor(fullHeight - height);
            if (extra > 1) {
                setStyle(drawing, { height: `${drawing.offsetHeight + extra}px` });
                await settle();
            }
        }
    }
    if (restores.length) {
        window.addEventListener("afterprint", () => setTimeout(() => restores.reverse().forEach((f) => f()), RESTORE_DELAY_MS), { once: true });
    }
    fitPrintToPage();
    window.print();
}
