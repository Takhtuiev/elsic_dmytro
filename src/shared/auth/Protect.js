import React, { cloneElement, isValidElement } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { useAccessWatch, useAuth } from "./AuthProvider";

// Показывает children, если у пользователя есть право (permission) и/или роль (role).
// Без входа — переход на страницу входа с возвратом сюда; без прав — fallback, и пока он
// показан, права проверяются заново: выданный администратором доступ откроет страницу сам.
export default function Protect({ permission, role, fallback = null, children }) {
    const { loading, isSignedIn, hasPermission, hasRole } = useAuth();
    const location = useLocation();
    const denied = (permission && !hasPermission(permission)) || (role && !hasRole(role));
    useAccessWatch(!loading && isSignedIn && Boolean(denied));

    if (loading) {
        return (
            <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
                <CircularProgress size={28} />
            </Box>
        );
    }
    if (!isSignedIn) {
        const returnTo = `${location.pathname}${location.search}`;
        return <Navigate to={`/sign-in?returnTo=${encodeURIComponent(returnTo)}`} replace />;
    }
    // fallback узнаёт, какого права не хватает (если не задано явно)
    if (denied) {
        return isValidElement(fallback) && typeof fallback.type !== "string"
            ? cloneElement(fallback, { permission: fallback.props.permission ?? permission, role: fallback.props.role ?? role })
            : fallback;
    }
    return children;
}
