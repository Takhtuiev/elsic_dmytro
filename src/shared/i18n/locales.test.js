import fs from "fs";
import path from "path";
import en from "./locales/en.json";
import de from "./locales/de.json";
import uk from "./locales/uk.json";

// Числовые формы у языков разные (one, few, many, other): сравнивается ключ без окончания
const PLURAL = /_(zero|one|two|few|many|other)$/;
const flatten = (node, path = "") => Object.entries(node).flatMap(([key, value]) => (
    typeof value === "string" ? [[path + key, value]] : flatten(value, `${path}${key}.`)
));
const names = (text) => [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort().join();
const describeLocale = (messages) => new Map(flatten(messages).map(([key, text]) => [key.replace(PLURAL, ""), names(text)]));

test.each([["de", de], ["uk", uk]])("%s: те же ключи и параметры, что в английском", (_, messages) => {
    expect(Object.fromEntries(describeLocale(messages))).toEqual(Object.fromEntries(describeLocale(en)));
});

test.each([["en", en], ["de", de], ["uk", uk]])("%s: все числовые формы языка", (code, messages) => {
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    const keys = new Set(flatten(messages).map(([key]) => key));
    const plural = [...keys].filter((key) => PLURAL.test(key)).map((key) => key.replace(PLURAL, ""));
    for (const base of new Set(plural)) for (const form of forms) expect(keys).toContain(`${base}_${form}`);
});

// Строки вида «раздел.ключ» в коде: такой ключ (или раздел) есть в словаре — опечатка
// показала бы ключ вместо текста. Страница оптимизатора — только на английском, без словаря
test("ключи в коде есть в словаре", () => {
    const SRC = path.join(__dirname, "../..");
    const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
        e.name === "optimizer" ? [] : e.isDirectory() ? files(path.join(dir, e.name)) : /(?<!\.test)\.js$/.test(e.name) ? [path.join(dir, e.name)] : []
    ));
    const known = new Set(flatten(en).flatMap(([key]) => {
        const parts = key.replace(PLURAL, "").split(".");
        return parts.map((_, i) => parts.slice(0, i + 1).join("."));
    }));
    const LITERAL = new RegExp(`"((?:${Object.keys(en).join("|")})\\.[\\w.]+)"`, "g");
    const unknown = files(SRC).flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(LITERAL)]
        .filter(([, key]) => !known.has(key))
        .map(([, key]) => `${path.relative(SRC, file)}: ${key}`));
    expect(unknown).toEqual([]);
});
