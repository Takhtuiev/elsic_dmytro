import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch } from "./api";

// Текущий пользователь, его роли и права. Источник истины — сервер (/api/auth/me);
// проверки здесь только управляют интерфейсом, доступ к данным проверяет API.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [providers, setProviders] = useState({ password: true, google: false });

    const refresh = useCallback(async () => {
        try {
            const data = await apiFetch("/auth/me");
            setUser(data?.user ?? null);
        } catch {
            setUser(null);
        } finally {
            setLoading(false);
        }
    }, []);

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

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
    return context;
}
