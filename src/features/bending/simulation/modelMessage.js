// Сообщение модели — код и параметры — на языке интерфейса (английский текст самой модели — для журнала оптимизатора).
// Имена параметров: …S — длительность в секундах, перечисленные в WORDS — слово из словаря
import { formatDuration } from "../../../shared/i18n/format";

const WORDS = {
    side: { top: "heating.sideTop", bottom: "heating.sideBottom" },
    heater: { top: "status.heaterTop", bottom: "status.heaterBottom" },
    what: { min: "status.whatMin", surface: "status.whatSurface" }
};

export function modelMessage(t, { code, params = {} }) {
    const values = Object.entries(params).map(([name, value]) => [
        name,
        WORDS[name] ? t(WORDS[name][value]) : name.endsWith("S") ? formatDuration(value) : value
    ]);
    return t(`status.${code}`, Object.fromEntries(values));
}
