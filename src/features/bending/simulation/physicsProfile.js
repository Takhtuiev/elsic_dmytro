// Всё, от чего зависит расчёт нагрева, и ключ этих значений: пока ключ тот же, расчёт не повторяется — ввели ли то же
// число, нажали «Apply» без изменений или выбрали тот же материал
import { dataOf } from "../data/catalog";

// Одинаковые значения — одинаковая строка; порядок полей не важен
export const valueKey = (value) => JSON.stringify(value, (_, v) => (
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
));

// Полки и углы на нагрев не влияют. Имена и служебные поля справочника, а также запасной режим точности
// (customAccuracyParams) в ключ не входят
export function physicsProfileOf({ thickness, material, machine, simulation }) {
    if (!(Number(thickness) > 0) || !material || !machine || !simulation) return null;
    const { customAccuracyParams, ...used } = simulation;
    return {
        thickness: Number(thickness),
        material,
        machine,
        simulation,
        key: valueKey([Number(thickness), dataOf(material), dataOf(machine), used])
    };
}
