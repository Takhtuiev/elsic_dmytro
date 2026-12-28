// Языки интерфейса. Тексты — в locales/*.json: одинаковые ключи во всех языках (проверяет locales.test.js).
// Данные из базы (названия материалов, станков, деталей, ролей) не переводятся.
// Английский всегда загружен: он показывается, если перевода нет; остальные языки загружаются при выборе
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import { localizeDecimals } from "./decimals";

export const LANGUAGES = [
    { code: "en", short: "EN", label: "English" },
    { code: "de", short: "DE", label: "Deutsch" },
    { code: "uk", short: "UA", label: "Українська" }
];
const LOADERS = {
    de: () => import("./locales/de.json"),
    uk: () => import("./locales/uk.json")
};
const STORAGE_KEY = "language";
const isSupported = (code) => LANGUAGES.some((l) => l.code === code);

const remembered = () => {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
};
// Выбранный раньше в этом браузере, иначе — первый подходящий из языков браузера
const initialLanguage = () => [remembered(), ...(navigator.languages ?? []).map((l) => l.slice(0, 2).toLowerCase())].find(isSupported) ?? "en";

i18n.use(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: "en",
    fallbackLng: "en",
    nsSeparator: false, // в ключах прав есть двоеточие: «calculation:use»
    interpolation: {
        escapeValue: false, // React экранирует сам
        alwaysFormat: true, // числа в подстановках — с десятичной запятой, где она принята
        format: (value) => (typeof value === "number" ? localizeDecimals(value, i18n.language) : value)
    },
    returnNull: false
});
i18n.on("languageChanged", (code) => { document.documentElement.lang = code; });

export async function changeLanguage(code) {
    if (!isSupported(code)) return;
    if (LOADERS[code] && !i18n.hasResourceBundle(code, "translation")) {
        const messages = await LOADERS[code]();
        i18n.addResourceBundle(code, "translation", messages.default ?? messages);
    }
    try { localStorage.setItem(STORAGE_KEY, code); } catch { /* хранилище недоступно — язык до закрытия страницы */ }
    await i18n.changeLanguage(code);
}

// Первый показ страницы ждёт язык; не загрузился (нет связи) — английский
export const languageReady = changeLanguage(initialLanguage()).catch(() => {});

export default i18n;
