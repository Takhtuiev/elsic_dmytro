import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { useAuth } from "./AuthProvider";

// Показывает children, если у пользователя есть право (permission) и/или роль (role).
// Без входа — переход на страницу входа с возвратом сюда; без прав — fallback.
export default function Protect({ permission, role, fallback = null, children }) {
    const { loading, isSignedIn, hasPermission, hasRole } = useAuth();
    const location = useLocation();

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
    if ((permission && !hasPermission(permission)) || (role && !hasRole(role))) return fallback;
    return children;
}
