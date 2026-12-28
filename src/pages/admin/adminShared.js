// Общее для страниц администрирования
import React from "react";
import { useTranslation } from "react-i18next";
import { Box, Checkbox, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { permissionTitle } from "../../shared/auth/format";
import { StatusBadge } from "../../shared/ui/panels";

export const ADMIN_ROLE = "admin";

// Статус пользователя для таблицы и панели
export function userStatus(user) {
    if (!user.isActive) return { label: "admin.statusDisabled", tone: "default" };
    if (user.roles.includes(ADMIN_ROLE)) return { label: "admin.statusAdmin", tone: "primary" };
    if (user.permissions.length === 0) return { label: "admin.noAccess", tone: "warning" };
    return { label: "admin.statusActive", tone: "success" };
}

export const UserStatusBadge = ({ user }) => {
    const { t } = useTranslation();
    const status = userStatus(user);
    return <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>;
};

// Пароль для выдачи пользователю: без похожих символов (0/O, 1/l)
const PASSWORD_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generatePassword(length = 14) {
    const bytes = new Uint32Array(length);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length]).join("");
}

// Список ролей с галочками: название, пояснение и права роли
export function RoleChecklist({ roles, value, onChange, disabled }) {
    const { t } = useTranslation();
    const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
            {roles.map((role) => {
                const checked = value.includes(role.key);
                return (
                    <Box
                        key={role.key}
                        component="label"
                        sx={(theme) => ({
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 1,
                            p: 1,
                            borderRadius: 1.5,
                            border: "1px solid",
                            borderColor: checked ? theme.palette.primary.main : theme.palette.divider,
                            bgcolor: checked ? alpha(theme.palette.primary.main, 0.05) : "transparent",
                            cursor: disabled ? "default" : "pointer",
                            opacity: disabled ? 0.6 : 1
                        })}
                    >
                        <Checkbox
                            size="small"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggle(role.key)}
                            sx={{ p: 0.25, mt: 0.1 }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600, lineHeight: 1.4 }}>{role.name}</Typography>
                            <Typography sx={{ fontSize: "0.76rem", color: "text.secondary", lineHeight: 1.4 }}>
                                {role.permissions.length
                                    ? role.permissions.map((p) => permissionTitle(p)).join(" · ")
                                    : t("admin.noPermissions")}
                            </Typography>
                        </Box>
                    </Box>
                );
            })}
        </Box>
    );
}

export const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
