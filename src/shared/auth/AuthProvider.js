import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "./api";

// Текущий пользователь, его роли и права. Источник истины — сервер (/api/auth/me);
// проверки здесь только управляют интерфейсом, доступ к данным проверяет API.

const AuthContext = createContext(null);

// Права меняются на сервере (администратор выдал роль) — интерфейс узнаёт об этом:
// при возврате на вкладку (не чаще FOCUS_REFRESH_MS) и, пока доступа нет, каждые ACCESS_POLL_MS
const FOCUS_REFRESH_MS = 15_000;
const ACCESS_POLL_MS = 10_000;

const sameUser = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [providers, setProviders] = useState({ password: true, google: false });

    const lastRefresh = useRef(0);

    // Тот же объект, если ничего не изменилось: страница не перерисовывается зря
    const refresh = useCallback(async () => {
        lastRefresh.current = Date.now();
        try {
            const data = await apiFetch("/auth/me");
            const next = data?.user ?? null;
            setUser((prev) => (sameUser(prev, next) ? prev : next));
        } catch (e) {
            // Нет связи — оставляем как есть; 401 и прочее — пользователь вышел
            if (e.status !== 0) setUser(null);
        } finally {
            setLoading(false);
        }
    }, []);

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
        apiFetch("/auth/providers")
            .then((data) => setProviders({ password: true, google: Boolean(data?.google) }))
            .catch(() => {});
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

    const changePassword = useCallback(async (currentPassword, newPassword) => {
        await apiFetch("/auth/me/password", { method: "POST", body: { currentPassword, newPassword } });
        await refresh();
    }, [refresh]);

    const value = useMemo(() => ({
        user,
        loading,
        providers,
        isSignedIn: Boolean(user),
        hasPermission: (permission) => Boolean(user?.permissions?.includes(permission)),
        hasRole: (role) => Boolean(user?.roles?.includes(role)),
        refresh,
        login,
        register,
        logout,
        loginWithGoogle,
        updateProfile,
        changePassword
    }), [user, loading, providers, refresh, login, register, logout, loginWithGoogle, updateProfile, changePassword]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Пока active — периодически спрашивать сервер о правах (только когда вкладка видна).
// Как только права пришли, компоненты, зависящие от useAuth, перерисуются сами.
export function useAccessWatch(active) {
    const { refresh } = useAuth();
    useEffect(() => {
        if (!active) return undefined;
        const timer = setInterval(() => {
            if (document.visibilityState === "visible") refresh();
        }, ACCESS_POLL_MS);
        return () => clearInterval(timer);
    }, [active, refresh]);
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
    return context;
}
