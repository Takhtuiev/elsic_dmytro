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
// высота чертежа профиля, как на компьютере (верхний предел clamp(220px, 42vw, 440px) в BendingPreview)
const PRINT_DRAWING_HEIGHT_PX = 440;
// Время на перерисовку под новый размер (ResizeObserver → кадр анимации → рендер React)
const RELAYOUT_WAIT_MS = 300;
// На телефоне печать идёт в фоне: окно печати строит страницу уже после возврата из window.print()
// и «afterprint», и перестраивает её при смене настроек. Поэтому прежний вид возвращается только
// когда пользователь снова трогает страницу (окно печати закрыто)
const RESTORE_EVENTS = ["pointerdown", "touchstart", "keydown", "wheel"];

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

// Печать кнопкой: на телефоне панель перед печатью раскладывается как на компьютере — в ширину
// настольного экрана и с чертежом профиля компьютерной высоты, перерисовывается, затем печать,
// после — как было. На компьютере печать без изменений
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
            const drawing = preview.querySelector(".bend-preview-drawing");
            if (drawing) setStyle(drawing, { height: `${PRINT_DRAWING_HEIGHT_PX}px` });
            await settle();
        }
    }
    fitPrintToPage();
    window.print();
    if (restores.length) {
        const restore = () => {
            RESTORE_EVENTS.forEach((e) => document.removeEventListener(e, restore, true));
            restores.reverse().forEach((f) => f());
        };
        // после текущего нажатия на кнопку печати
        setTimeout(() => RESTORE_EVENTS.forEach((e) => document.addEventListener(e, restore, true)), 0);
    }
}
