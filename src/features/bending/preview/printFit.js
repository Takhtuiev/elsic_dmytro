// Печать расчёта на одну страницу: панель масштабируется целиком, чтобы влезть в лист.
// Кнопка печати в программе перед этим подгоняет панель под лист (см. printOnePage).
// Размер листа и поля совпадают с @page в src/index.css (A4, поля 10 мм).

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 10;
// Запас на округление высот строк при печати, доля страницы
const FIT_RESERVE = 0.02;

// Панель в экранной ширине по пропорциям не похожа на лист: на телефоне это узкая высокая колонка, на
// компьютере — графики в два ряда по два, и часть ширины листа пустует. Перед печатью панель временно
// раскладывается в ширину, при которой графики стоят по три в ряд, а панель близка по пропорциям к A4
const PRINT_LAYOUT_WIDTH_PX = 1100;
// наименьшая высота чертежа профиля при печати — как на компьютере (верхний предел clamp(220px, 42vw, 440px) в BendingPreview)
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
    // результаты на телефоне скрыты, пока открыта вкладка ввода, но печатаются всегда
    const results = Array.from(preview.querySelectorAll(".bend-preview-bottom"));
    const all = [...hidden, ...results];
    const saved = all.map((el) => el.style.display);
    hidden.forEach((el) => { el.style.display = "none"; });
    results.forEach((el) => { el.style.display = "flex"; });
    const size = { width: preview.offsetWidth, height: preview.scrollHeight };
    all.forEach((el, i) => { el.style.display = saved[i]; });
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

// Печать кнопкой: панель перед печатью раскладывается под лист (ширина, высота чертежа), перерисовывается,
// затем печать, после — как было. Результат одинаковый с любого экрана
export async function printOnePage() {
    const preview = document.querySelector(".bend-preview");
    const restores = [];
    const setStyle = (el, props) => {
        const saved = Object.fromEntries(Object.keys(props).map((k) => [k, el.style[k]]));
        Object.assign(el.style, props);
        restores.push(() => Object.assign(el.style, saved));
    };
    if (preview) {
        // вкладка ввода на телефоне: результаты показать до печати, чтобы графики успели нарисоваться
        const results = preview.querySelector(".bend-preview-bottom");
        if (results && getComputedStyle(results).display === "none") {
            setStyle(results, { display: "flex" });
            await settle();
        }
        if (preview.offsetWidth > 0 && preview.offsetWidth !== PRINT_LAYOUT_WIDTH_PX) {
            setStyle(preview, { width: `${PRINT_LAYOUT_WIDTH_PX}px`, maxWidth: "none" });
            const drawing = preview.querySelector(".bend-preview-drawing");
            if (drawing) {
                setStyle(drawing, { height: `${PRINT_DRAWING_HEIGHT_PX}px` });
                await settle();
                // высота листа, оставшаяся снизу, — чертежу
                const { width, height } = measurePrinted(preview);
                const free = width * (pageHeightPx() / pageWidthPx()) - height;
                if (free > 0) setStyle(drawing, { height: `${Math.floor(PRINT_DRAWING_HEIGHT_PX + free)}px` });
            }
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
        // на компьютере print() ждёт закрытия окна печати — вид возвращается сразу
        if (!window.matchMedia("(pointer: coarse)").matches) {
            restore();
            return;
        }
        // после текущего нажатия на кнопку печати
        setTimeout(() => RESTORE_EVENTS.forEach((e) => document.addEventListener(e, restore, true)), 0);
    }
}
