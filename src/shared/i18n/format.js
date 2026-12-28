// Числа, единицы, время и даты на языке интерфейса. Функции читают текущий язык при вызове: компонент обновится
// при смене языка, если использует useTranslation
import i18n from "./index";
import { localizeDecimals } from "./decimals";
import { formatTime } from "./duration";

// Число: digits знаков после запятой или как есть
export const formatNumber = (value, digits) => localizeDecimals(digits === undefined ? value : Number(value).toFixed(digits), i18n.language);

// Единица измерения: «mm» → «мм»; нет в словаре — как есть
export const unitText = (unit) => (unit ? i18n.t(`units.${unit}`, { defaultValue: unit }) : unit);

// Длительность: «1m 48s», «1min 48s», «1хв 48с»
export const formatDuration = (seconds) => formatTime(seconds, {
    h: i18n.t("units.timeHours"), m: i18n.t("units.timeMinutes"), s: i18n.t("units.timeSeconds")
});

const UNITS = [
    ["year", 365 * 24 * 3600],
    ["month", 30 * 24 * 3600],
    ["week", 7 * 24 * 3600],
    ["day", 24 * 3600],
    ["hour", 3600],
    ["minute", 60]
];

// «5 minutes ago», «gestern»; меньше минуты — «just now»
export function relativeTime(value) {
    if (!value) return i18n.t("common.never");
    const seconds = (new Date(value).getTime() - Date.now()) / 1000;
    if (Math.abs(seconds) < 60) return i18n.t("common.justNow");
    const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s);
    return new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(Math.round(seconds / size), unit);
}

export const formatDate = (value) => (value
    ? new Date(value).toLocaleDateString(i18n.language, { year: "numeric", month: "short", day: "numeric" })
    : "—");
