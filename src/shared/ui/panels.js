// Общие элементы страниц аккаунта и администрирования: заголовок страницы, панели
// с заголовком-линией, строки «подпись — значение», плитки статистики, подтверждение.
// Стиль — как у расчёта гибки: тонкие линии, мелкие прописные заголовки, без теней.
import React from "react";
import {
    Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Typography
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { displayName, initials } from "../auth/format";

export const NUMERIC_SX = { fontVariantNumeric: "tabular-nums" };

export const PageHeader = ({ title, subtitle, action }) => (
    <Box sx={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 2, flexWrap: "wrap", mb: 2.5 }}>
        <Box sx={{ minWidth: 0 }}>
            <Typography component="h1" sx={{ fontSize: { xs: "1.35rem", sm: "1.6rem" }, fontWeight: 700, letterSpacing: "-0.01em", lineHeight: 1.2 }}>
                {title}
            </Typography>
            {subtitle && <Typography sx={{ fontSize: "0.875rem", color: "text.secondary", mt: 0.5 }}>{subtitle}</Typography>}
        </Box>
        {action}
    </Box>
);

export const SectionTitle = ({ children, action }) => (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 28 }}>
        <Typography component="h2" sx={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "text.secondary", whiteSpace: "nowrap" }}>
            {children}
        </Typography>
        <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
        {action}
    </Box>
);

// Панель с заголовком; description — одна строка пояснения под заголовком
export const Panel = ({ title, description, action, children, sx }) => (
    <Paper variant="outlined" sx={{ borderRadius: 2, p: { xs: 2, sm: 2.5 }, ...sx }}>
        {title && <SectionTitle action={action}>{title}</SectionTitle>}
        {description && <Typography sx={{ fontSize: "0.82rem", color: "text.secondary", mt: 0.75 }}>{description}</Typography>}
        <Box sx={{ mt: title || description ? 1.75 : 0 }}>{children}</Box>
    </Paper>
);

// Строка списка: значок, заголовок и пояснение, справа — действие; строки разделены линией
export const ListRow = ({ icon, title, subtitle, badge, action, muted, onClick }) => (
    <Box
        onClick={onClick}
        sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            py: 1.25,
            borderTop: "1px solid",
            borderColor: "divider",
            "&:first-of-type": { borderTop: 0, pt: 0.25 },
            opacity: muted ? 0.55 : 1,
            cursor: onClick ? "pointer" : "default"
        }}
    >
        {icon && <Box sx={{ color: "text.secondary", display: "flex", flexShrink: 0 }}>{icon}</Box>}
        <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <Typography sx={{ fontSize: "0.9rem", fontWeight: 600, lineHeight: 1.35 }}>{title}</Typography>
                {badge}
            </Box>
            {subtitle && <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", lineHeight: 1.4 }}>{subtitle}</Typography>}
        </Box>
        {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
    </Box>
);

// Подпись — значение (сводка профиля)
export const MetaRow = ({ label, children }) => (
    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, py: 0.75, borderTop: "1px solid", borderColor: "divider", fontSize: "0.82rem" }}>
        <Typography component="span" sx={{ fontSize: "inherit", color: "text.secondary" }}>{label}</Typography>
        <Typography component="span" sx={{ fontSize: "inherit", fontWeight: 500, textAlign: "right", ...NUMERIC_SX }}>{children}</Typography>
    </Box>
);

// Небольшой цветной ярлык статуса
export const StatusBadge = ({ tone = "default", children }) => (
    <Box
        component="span"
        sx={(theme) => {
            const color = tone === "default" ? theme.palette.text.secondary : theme.palette[tone].main;
            return {
                display: "inline-flex",
                alignItems: "center",
                height: 20,
                px: 0.75,
                borderRadius: 1,
                fontSize: "0.7rem",
                fontWeight: 700,
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
                color,
                bgcolor: alpha(color, theme.palette.mode === "dark" ? 0.18 : 0.1)
            };
        }}
    >
        {children}
    </Box>
);

// Плитка статистики: подпись и крупное число; active — выбранный фильтр
export const StatTile = ({ label, value, tone, active, onClick, sx }) => (
    <Box
        component={onClick ? "button" : "div"}
        type={onClick ? "button" : undefined}
        onClick={onClick}
        sx={(theme) => ({
            textAlign: "left",
            font: "inherit",
            color: "inherit",
            minWidth: 0,
            px: 1.75,
            py: 1.25,
            borderRadius: 2,
            border: "1px solid",
            borderColor: active ? theme.palette.primary.main : theme.palette.divider,
            bgcolor: active ? alpha(theme.palette.primary.main, 0.06) : theme.palette.background.paper,
            cursor: onClick ? "pointer" : "default",
            transition: "border-color 120ms",
            "&:hover": onClick ? { borderColor: theme.palette.primary.main } : undefined,
            ...sx
        })}
    >
        <Typography noWrap sx={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "text.secondary" }}>
            {label}
        </Typography>
        <Typography sx={{ fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.25, color: tone ? `${tone}.main` : "text.primary", ...NUMERIC_SX }}>
            {value}
        </Typography>
    </Box>
);

export const UserAvatar = ({ user, size = 36 }) => (
    <Avatar
        src={user?.avatarUrl || undefined}
        alt={displayName(user)}
        slotProps={{ img: { referrerPolicy: "no-referrer" } }}
        sx={{ width: size, height: size, fontSize: size * 0.38, fontWeight: 700, bgcolor: "primary.main" }}
    >
        {initials(user)}
    </Avatar>
);

// Диалог подтверждения необратимого действия
export const ConfirmDialog = ({ open, title, text, confirmLabel = "Confirm", tone = "error", onConfirm, onClose, busy }) => (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: "1.05rem", fontWeight: 700 }}>{title}</DialogTitle>
        <DialogContent>
            <Typography sx={{ fontSize: "0.9rem", color: "text.secondary" }}>{text}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={onClose} sx={{ textTransform: "none" }}>Cancel</Button>
            <Button variant="contained" color={tone} disabled={busy} onClick={onConfirm} sx={{ textTransform: "none" }}>{confirmLabel}</Button>
        </DialogActions>
    </Dialog>
);
