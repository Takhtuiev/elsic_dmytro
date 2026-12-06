// Запросы к своему API. Адрес относительный (/api/...): в разработке его проксирует
// dev-сервер (src/setupProxy.js), на Render — правило Rewrite на бекенд. Поэтому
// cookie сессии принадлежит домену сайта.

export class ApiError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export async function apiFetch(path, { method = "GET", body } = {}) {
    const headers = {};
    if (method !== "GET") headers["X-Requested-With"] = "fetch"; // проверка CSRF на сервере
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
        response = await fetch(`/api${path}`, {
            method,
            headers,
            credentials: "same-origin",
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
    } catch {
        throw new ApiError(0, "No connection to the server");
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        throw new ApiError(response.status, data?.error || `Request failed (${response.status})`, data?.code);
    }
    return data;
}
