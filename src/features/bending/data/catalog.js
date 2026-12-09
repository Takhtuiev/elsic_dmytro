// Справочники материалов и станков и общий список деталей с сервера (/api/catalog). Одно общее хранилище на приложение:
// его читают страница расчёта и окна справочников (они рисуются вне страницы, в DialogManager).
// Элемент для модели — плоский объект { id, version, name, ...параметры }: как раньше в parameters.js,
// плюс id и version записи в базе.
import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "../../../shared/auth/api";

const EMPTY = { status: "idle", materials: [], machines: [], parts: [], canManage: false, error: null };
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

const KIND_LIST = { material: "materials", machine: "machines", part: "parts" };

// Запись базы → объект модели и обратно. У детали ещё права и автор (только для показа)
const toModel = (item) => ({
    id: item.id,
    version: item.version,
    name: item.name,
    ...item.data,
    ...(item.kind === "part" && { canEdit: item.canEdit, isMine: item.isMine, createdBy: item.createdBy, updatedAt: item.updatedAt })
});
const toPayload = ({ id, version, name, canEdit, isMine, createdBy, updatedAt, ...data }) => ({ name, data, version });

export function loadCatalog({ force = false } = {}) {
    if (pending) return pending;
    if (!force && state.status === "ready") return Promise.resolve(state);
    if (state.status !== "ready") setState({ status: "loading", error: null });
    pending = apiFetch("/catalog")
        .then((r) => {
            setState({
                status: "ready",
                error: null,
                materials: r.materials.map(toModel),
                machines: r.machines.map(toModel),
                parts: (r.parts || []).map(toModel),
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
    // Детали — по имени, как отдаёт сервер; справочники — в своём порядке
    if (kind === "part") next.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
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
