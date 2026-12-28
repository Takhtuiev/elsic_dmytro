// Справочники материалов, станков и профилей коробов с сервера (/api/catalog). Одно общее хранилище на приложение:
// его читают страница расчёта и окна справочников (они рисуются вне страницы, в DialogManager).
// Детали при загрузке не приходят (их может быть много): окно деталей запрашивает их порциями
// (fetchParts), а в parts хранятся только детали, уже встреченные в этой вкладке — открытые,
// сохранённые, показанные в списке.
// Элемент для модели — плоский объект { id, version, name, ...параметры }: как раньше в parameters.js,
// плюс id и version записи в базе.
import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "../../../shared/auth/api";

const EMPTY = { status: "idle", materials: [], machines: [], boxProfiles: [], parts: [], canManage: false, error: null };
let state = EMPTY;
const listeners = new Set();
let pending = null;

const setState = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
};
const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
const getSnapshot = () => state;

const KIND_LIST = { material: "materials", machine: "machines", box: "boxProfiles", part: "parts" };

// Запись базы → объект модели и обратно. У детали ещё права и автор, у материала — сколько деталей
// его используют, у профиля короба — сколько станков (только для показа, на сервер не отправляются)
const toModel = (item) => ({
    id: item.id,
    version: item.version,
    name: item.name,
    ...item.data,
    ...(item.partCount !== undefined && { partCount: item.partCount }),
    ...(item.machineCount !== undefined && { machineCount: item.machineCount }),
    ...(item.kind === "part" && { canEdit: item.canEdit, isMine: item.isMine, createdBy: item.createdBy, updatedAt: item.updatedAt })
});
// Содержание записи — без имени и служебных полей
export const dataOf = ({ id, version, name, canEdit, isMine, createdBy, updatedAt, partCount, machineCount, ...data }) => data;
const toPayload = (item) => ({ name: item.name, data: dataOf(item), version: item.version });

export function loadCatalog({ force = false } = {}) {
    if (pending) return pending;
    if (!force && state.status === "ready") return Promise.resolve(state);
    if (state.status !== "ready") setState({ status: "loading", error: null });
    pending = apiFetch("/catalog")
        .then((r) => {
            // Ответ мог уйти до сохранения, которое завершилось раньше него: запись новее (больше версия)
            // из хранилища не заменяется устаревшей
            const fresher = (list, current) => list.map(toModel).map((item) => {
                const known = current.find((x) => x.id === item.id);
                return known && known.version > item.version ? known : item;
            });
            setState({
                status: "ready",
                error: null,
                materials: fresher(r.materials, state.materials),
                machines: fresher(r.machines, state.machines),
                boxProfiles: fresher(r.boxProfiles || [], state.boxProfiles),
                canManage: Boolean(r.canManage)
            });
            return state;
        })
        .catch((error) => {
            // Уже загруженные данные не теряем: ошибка обновления — только сообщение
            setState(state.status === "ready" ? { error } : { status: "error", error });
            throw error;
        })
        .finally(() => { pending = null; });
    return pending;
}

const replaceItem = (kind, item) => {
    const key = KIND_LIST[kind];
    const list = state[key];
    const exists = list.some((x) => x.id === item.id);
    const next = exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    setState({ [key]: next });
    return item;
};

// Сохранить изменения записи (version — с какой версии начиналась правка)
export async function saveCatalogItem(kind, value) {
    const { item } = await apiFetch(`/catalog/${kind}/${value.id}`, { method: "PUT", body: toPayload(value) });
    return replaceItem(kind, toModel(item));
}

export async function createCatalogItem(kind, value) {
    const { name, data } = toPayload(value);
    const { item } = await apiFetch(`/catalog/${kind}`, { method: "POST", body: { name, data } });
    return replaceItem(kind, toModel(item));
}

export async function deleteCatalogItem(kind, id) {
    await apiFetch(`/catalog/${kind}/${id}`, { method: "DELETE" });
    const key = KIND_LIST[kind];
    setState({ [key]: state[key].filter((x) => x.id !== id) });
}

// Детали порциями: q — часть имени; { parts, hasMore }. Полученные детали попадают в кэш parts
export async function fetchParts({ q = "", offset = 0, limit = 50 } = {}) {
    const params = new URLSearchParams({ q, offset: String(offset), limit: String(limit) });
    const r = await apiFetch(`/catalog/parts?${params}`);
    const parts = r.parts.map(toModel);
    rememberParts(parts);
    return { parts, hasMore: Boolean(r.hasMore) };
}

// Одна деталь по id (null — не найдена или нет доступа)
export async function fetchPart(id) {
    const r = await apiFetch(`/catalog/parts/${encodeURIComponent(id)}`);
    if (!r?.part) return null;
    const part = toModel(r.part);
    rememberParts([part]);
    return part;
}

// Деталь с этим именем (без учёта регистра) или null — для вопроса «заменить или сохранить копией»
export async function findPartByName(name) {
    const target = name.trim().toLowerCase();
    const { parts } = await fetchParts({ q: name.trim(), limit: 200 });
    return parts.find((p) => p.name.toLowerCase() === target) || null;
}

function rememberParts(parts) {
    if (!parts.length) return;
    const byId = new Map(state.parts.map((p) => [p.id, p]));
    for (const p of parts) byId.set(p.id, p);
    setState({ parts: [...byId.values()] });
}

// Станок для расчёта: у нагревателя со ссылкой на профиль короба — параметры профиля (box). Нижний
// нагреватель без ссылки берёт профиль верхнего (так считает модель). Профиль подставляется при каждом
// расчёте, поэтому правка профиля в справочнике сразу видна в расчёте
const BOX_FIELDS = ["wallContour", "heaterWidthMm", "heaterHeightMm", "heaterOffsetMm", "heaterEmissivity", "profileEmissivity", "wallBrightness", "profileHeating"];
export function resolveMachine(machine, boxProfiles) {
    if (!machine?.heaters) return machine;
    return {
        ...machine,
        heaters: machine.heaters.map((heater) => {
            const profile = heater?.boxProfileId ? boxProfiles.find((b) => b.id === heater.boxProfileId) : null;
            if (!profile) return heater;
            return { ...heater, box: Object.fromEntries(BOX_FIELDS.filter((k) => profile[k] !== undefined).map((k) => [k, profile[k]])) };
        })
    };
}

// Тот же элемент справочника: по id, у старых значений без id — по имени
export const sameCatalogItem = (a, b) => a === b || (a?.id && b?.id ? a.id === b.id : a?.name != null && a?.name === b?.name);

// Справочники; autoload — загрузить при первом использовании
export function useCatalog({ autoload = true } = {}) {
    const snapshot = useSyncExternalStore(subscribe, getSnapshot);
    useEffect(() => {
        if (autoload && snapshot.status === "idle") loadCatalog().catch(() => {});
    }, [autoload, snapshot.status]);
    return snapshot;
}
