import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "./api";

// Текущий пользователь, его роли и права. Источник истины — сервер (/api/auth/me);
// проверки здесь только управляют интерфейсом, доступ к данным проверяет API.

const AuthContext = createContext(null);

// Права меняются на сервере (администратор выдал роль) — интерфейс узнаёт об этом:
// при возврате на вкладку (не чаще FOCUS_REFRESH_MS) и, пока доступа нет, по расписанию
// ACCESS_POLL_STEPS: сразу после отказа администратор обычно и выдаёт доступ — проверки частые,
// дальше всё реже. Вкладка в фоне не опрашивает, возврат на неё проверяет сразу.
const FOCUS_REFRESH_MS = 2_000;
const ACCESS_POLL_STEPS = [
    { untilMs: 2 * 60_000, everyMs: 3_000 },
    { untilMs: 10 * 60_000, everyMs: 10_000 },
    { untilMs: Infinity, everyMs: 30_000 }
];
const pollInterval = (elapsedMs) => ACCESS_POLL_STEPS.find((step) => elapsedMs < step.untilMs).everyMs;

const sameUser = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const lastRefresh = useRef(0);
    // Личные настройки, которых ещё нет на сервере (сохраняются или не сохранились): действуют поверх серверных
    const unsavedSettings = useRef({});
    const withUnsaved = useCallback((next) => (next && Object.keys(unsavedSettings.current).length
        ? { ...next, settings: { ...next.settings, ...unsavedSettings.current } }
        : next), []);

    // Тот же объект, если ничего не изменилось: страница не перерисовывается зря
    const refresh = useCallback(async () => {
        lastRefresh.current = Date.now();
        try {
            const data = await apiFetch("/auth/me");
            const next = withUnsaved(data?.user ?? null);
            setUser((prev) => (sameUser(prev, next) ? prev : next));
        } catch (e) {
            // Нет связи — оставляем как есть; 401 и прочее — пользователь вышел
            if (e.status !== 0) setUser(null);
        } finally {
            setLoading(false);
        }
    }, [withUnsaved]);

    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === "visible" && Date.now() - lastRefresh.current > FOCUS_REFRESH_MS) refresh();
        };
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("focus", onVisible);
        return () => {
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("focus", onVisible);
        };
    }, [refresh]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const login = useCallback(async (email, password) => {
        const data = await apiFetch("/auth/login", { method: "POST", body: { email, password } });
        setUser(data.user);
        return data.user;
    }, []);

    const register = useCallback(async ({ email, password, name }) => {
        const data = await apiFetch("/auth/register", { method: "POST", body: { email, password, name } });
        setUser(data.user);
        return data.user;
    }, []);

    const logout = useCallback(async () => {
        await apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
        unsavedSettings.current = {};
        setSettingsError(false);
        setUser(null);
    }, []);

    // Вход через Google — полный переход страницы; после него сервер вернёт на returnTo
    const loginWithGoogle = useCallback((returnTo = "/") => {
        window.location.assign(`/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`);
    }, []);

    const updateProfile = useCallback(async (profile) => {
        const data = await apiFetch("/auth/me", { method: "PATCH", body: profile });
        setUser(data.user);
        return data.user;
    }, []);

    // Сохранить часть личных настроек в учётной записи. Действует сразу; не удалось сохранить — действует до
    // перезагрузки страницы (settingsError), следующая попытка отправляет всё несохранённое
    const [settingsError, setSettingsError] = useState(false);
    const saveSettings = useCallback(async (patch) => {
        unsavedSettings.current = { ...unsavedSettings.current, ...patch };
        const sent = unsavedSettings.current;
        setUser((prev) => withUnsaved(prev));
        try {
            await apiFetch("/auth/me/settings", { method: "PATCH", body: sent });
            if (unsavedSettings.current === sent) unsavedSettings.current = {};
            setSettingsError(false);
        } catch {
            setSettingsError(true);
        }
    }, [withUnsaved]);

    const changePassword = useCallback(async (currentPassword, newPassword) => {
        await apiFetch("/auth/me/password", { method: "POST", body: { currentPassword, newPassword } });
        await refresh();
    }, [refresh]);

    const value = useMemo(() => ({
        user,
        loading,
        isSignedIn: Boolean(user),
        hasPermission: (permission) => Boolean(user?.permissions?.includes(permission)),
        hasRole: (role) => Boolean(user?.roles?.includes(role)),
        refresh,
        login,
        register,
        logout,
        loginWithGoogle,
        updateProfile,
        saveSettings,
        settingsError,
        changePassword
    }), [user, loading, refresh, login, register, logout, loginWithGoogle, updateProfile, saveSettings, settingsError, changePassword]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Пока active — периодически спрашивать сервер о правах (только когда вкладка видна).
// Как только права пришли, компоненты, зависящие от useAuth, перерисуются сами.
export function useAccessWatch(active) {
    const { refresh } = useAuth();
    useEffect(() => {
        if (!active) return undefined;
        const startedAt = Date.now();
        let timer;
        const schedule = () => {
            timer = setTimeout(() => {
                if (document.visibilityState === "visible") refresh();
                schedule();
            }, pollInterval(Date.now() - startedAt));
        };
        schedule();
        return () => clearTimeout(timer);
    }, [active, refresh]);
}

// Способы входа (есть ли Google). Нужны только странице входа и аккаунта, поэтому запрашиваются
// там, при первом показе, и один раз за загрузку страницы
let providersPromise = null;
const DEFAULT_PROVIDERS = { password: true, google: false };
export function useProviders() {
    const [providers, setProviders] = useState(DEFAULT_PROVIDERS);
    useEffect(() => {
        let alive = true;
        if (!providersPromise) {
            providersPromise = apiFetch("/auth/providers")
                .then((data) => ({ password: true, google: Boolean(data?.google) }))
                .catch(() => { providersPromise = null; return DEFAULT_PROVIDERS; });
        }
        providersPromise.then((p) => { if (alive) setProviders(p); });
        return () => { alive = false; };
    }, []);
    return providers;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
    return context;
}
