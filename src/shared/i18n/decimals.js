// Готовая запись числа с десятичной точкой → с запятой, где она принята (везде, кроме английского)
export const localizeDecimals = (text, language) => (language === "en" ? String(text) : String(text).replace(/(\d)\.(?=\d)/g, "$1,"));
