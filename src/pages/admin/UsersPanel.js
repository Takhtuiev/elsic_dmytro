import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Box, InputAdornment, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead,
    TableRow, TextField, Tooltip, Typography
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import SearchIcon from "@mui/icons-material/Search";
import GoogleIcon from "@mui/icons-material/Google";
import KeyIcon from "@mui/icons-material/KeyOutlined";
import { displayName } from "../../shared/auth/format";
import { relativeTime } from "../../shared/i18n/format";
import { UserAvatar } from "../../shared/ui/panels";
import { ADMIN_ROLE, UserStatusBadge } from "./adminShared";

// Быстрые фильтры по статусу — со счётчиками, в одну строку
const FILTERS = [
    { key: "all", label: "admin.all", test: () => true },
    { key: "active", label: "admin.activeUsers", test: (u) => u.isActive },
    { key: "admins", label: "admin.admins", test: (u) => u.roles.includes(ADMIN_ROLE) },
    { key: "noAccess", label: "admin.noAccess", test: (u) => u.isActive && u.permissions.length === 0, tone: "warning" },
    { key: "disabled", label: "admin.disabledUsers", test: (u) => !u.isActive }
];

const FilterChip = ({ label, count, active, tone, onClick }) => (
    <Box
        component="button"
        type="button"
        onClick={onClick}
        aria-pressed={active}
        sx={(theme) => {
            const accent = theme.palette.primary.main;
            return {
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                height: 30,
                px: 1.25,
                font: "inherit",
                fontSize: "0.8rem",
                fontWeight: active ? 600 : 500,
                color: active ? accent : theme.palette.text.primary,
                bgcolor: active ? alpha(accent, 0.08) : "transparent",
                border: "1px solid",
                borderColor: active ? accent : theme.palette.divider,
                borderRadius: 99,
                cursor: "pointer",
                whiteSpace: "nowrap",
                "&:hover": { borderColor: accent }
            };
        }}
    >
        {label}
        <Box
            component="span"
            sx={{
                fontVariantNumeric: "tabular-nums",
                fontWeight: 700,
                color: tone && count > 0 ? `${tone}.main` : "text.secondary"
            }}
        >
            {count}
        </Box>
    </Box>
);

const headSx = {
    fontSize: "0.7rem",
    fontWeight: 700,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "text.secondary",
    whiteSpace: "nowrap",
    py: 1
};
const hideOnMobile = { display: { xs: "none", md: "table-cell" } };
const hideOnPhone = { display: { xs: "none", sm: "table-cell" } };

export default function UsersPanel({ users, roles, meId, onOpen }) {
    const { t } = useTranslation();
    const [search, setSearch] = useState("");
    const [role, setRole] = useState("");
    const [status, setStatus] = useState("all");
    const filter = FILTERS.find((f) => f.key === status).test;

    const roleName = (key) => roles.find((r) => r.key === key)?.name || key;

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users
            .filter((u) => filter(u))
            .filter((u) => !role || u.roles.includes(role))
            .filter((u) => !q || u.email.includes(q) || (u.name || "").toLowerCase().includes(q))
            .sort((a, b) => displayName(a).localeCompare(displayName(b)));
    }, [users, filter, role, search]);

    return (
        <>
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: 1.25 }}>
                <TextField
                    size="small"
                    placeholder={t("admin.searchUsers")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    sx={{ flex: "1 1 160px", maxWidth: 300, "& .MuiInputBase-root": { height: 34 } }}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
                />
                <TextField select size="small" value={role} onChange={(e) => setRole(e.target.value)}
                    sx={{ minWidth: 124, "& .MuiInputBase-root": { height: 34, fontSize: "0.875rem" } }}
                    slotProps={{ select: { displayEmpty: true } }}>
                    <MenuItem value="">{t("admin.allRoles")}</MenuItem>
                    {roles.map((r) => <MenuItem key={r.key} value={r.key}>{r.name}</MenuItem>)}
                </TextField>
                <Box sx={{ display: "flex", gap: 0.5, alignItems: "center", maxWidth: "100%", overflowX: "auto", scrollbarWidth: "none" }}>
                    {FILTERS.map((f) => (
                        <FilterChip
                            key={f.key}
                            label={t(f.label)}
                            count={users.filter(f.test).length}
                            tone={f.tone}
                            active={status === f.key}
                            onClick={() => setStatus(f.key)}
                        />
                    ))}
                </Box>
            </Box>

            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={headSx}>{t("common.user")}</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnPhone }}>{t("admin.roles")}</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnMobile }}>{t("admin.signInMethod")}</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnMobile }}>{t("common.lastActive")}</TableCell>
                            <TableCell sx={headSx} align="right">{t("admin.status")}</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {visible.map((user) => (
                            <TableRow
                                key={user.id}
                                hover
                                onClick={() => onOpen(user.id)}
                                sx={{ cursor: "pointer", opacity: user.isActive ? 1 : 0.55, "&:last-child td": { borderBottom: 0 } }}
                            >
                                <TableCell sx={{ py: 1.1 }}>
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
                                        <UserAvatar user={user} size={32} />
                                        <Box sx={{ minWidth: 0 }}>
                                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }} noWrap>
                                                {displayName(user)}
                                                {user.id === meId && <Typography component="span" sx={{ fontSize: "0.75rem", color: "text.secondary", fontWeight: 400 }}> · {t("admin.you")}</Typography>}
                                            </Typography>
                                            {user.name && <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }} noWrap>{user.email}</Typography>}
                                            <Typography sx={{ display: { sm: "none" }, fontSize: "0.75rem", color: "text.secondary" }} noWrap>
                                                {user.roles.map(roleName).join(", ")}
                                            </Typography>
                                        </Box>
                                    </Box>
                                </TableCell>
                                <TableCell sx={hideOnPhone}>
                                    <Typography sx={{ fontSize: "0.82rem" }}>
                                        {user.roles.map(roleName).join(", ") || <Box component="span" sx={{ color: "text.disabled" }}>—</Box>}
                                    </Typography>
                                </TableCell>
                                <TableCell sx={hideOnMobile}>
                                    <Box sx={{ display: "flex", gap: 0.75, color: "text.secondary" }}>
                                        {user.hasPassword && <Tooltip title={t("common.password")}><KeyIcon sx={{ fontSize: 18 }} /></Tooltip>}
                                        {user.googleLinked && <Tooltip title="Google"><GoogleIcon sx={{ fontSize: 18 }} /></Tooltip>}
                                    </Box>
                                </TableCell>
                                <TableCell sx={{ ...hideOnMobile, fontSize: "0.82rem", color: "text.secondary", whiteSpace: "nowrap" }}>
                                    {relativeTime(user.lastActiveAt)}
                                    {user.sessionCount > 0 && ` · ${t("admin.devicesCount", { count: user.sessionCount })}`}
                                </TableCell>
                                <TableCell align="right"><UserStatusBadge user={user} /></TableCell>
                            </TableRow>
                        ))}
                        {visible.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={5} sx={{ py: 4, textAlign: "center", color: "text.secondary", borderBottom: 0 }}>
                                    {t("admin.noMatches")}
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </TableContainer>
        </>
    );
}
