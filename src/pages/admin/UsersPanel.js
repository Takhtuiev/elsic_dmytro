import React, { useMemo, useState } from "react";
import {
    Box, Button, InputAdornment, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead,
    TableRow, TextField, Tooltip, Typography
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import PersonAddIcon from "@mui/icons-material/PersonAddAlt1Outlined";
import GoogleIcon from "@mui/icons-material/Google";
import KeyIcon from "@mui/icons-material/KeyOutlined";
import { displayName, relativeTime } from "../../shared/auth/format";
import { UserAvatar } from "../../shared/ui/panels";
import { UserStatusBadge } from "./adminShared";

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

export default function UsersPanel({ users, roles, meId, filter, onAdd, onOpen }) {
    const [search, setSearch] = useState("");
    const [role, setRole] = useState("");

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
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
                <TextField
                    size="small"
                    placeholder="Search name or email"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    sx={{ flex: "1 1 240px", maxWidth: 360 }}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
                />
                <TextField select size="small" value={role} onChange={(e) => setRole(e.target.value)} sx={{ minWidth: 170 }}
                    slotProps={{ select: { displayEmpty: true } }}>
                    <MenuItem value="">All roles</MenuItem>
                    {roles.map((r) => <MenuItem key={r.key} value={r.key}>{r.name}</MenuItem>)}
                </TextField>
                <Box sx={{ flex: 1 }} />
                <Button variant="contained" startIcon={<PersonAddIcon />} onClick={onAdd} sx={{ textTransform: "none" }}>
                    Add user
                </Button>
            </Box>

            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={headSx}>User</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnPhone }}>Roles</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnMobile }}>Sign-in</TableCell>
                            <TableCell sx={{ ...headSx, ...hideOnMobile }}>Last sign-in</TableCell>
                            <TableCell sx={headSx} align="right">Status</TableCell>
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
                                                {user.id === meId && <Typography component="span" sx={{ fontSize: "0.75rem", color: "text.secondary", fontWeight: 400 }}> · you</Typography>}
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
                                        {user.hasPassword && <Tooltip title="Password"><KeyIcon sx={{ fontSize: 18 }} /></Tooltip>}
                                        {user.googleLinked && <Tooltip title="Google"><GoogleIcon sx={{ fontSize: 18 }} /></Tooltip>}
                                    </Box>
                                </TableCell>
                                <TableCell sx={{ ...hideOnMobile, fontSize: "0.82rem", color: "text.secondary", whiteSpace: "nowrap" }}>
                                    {relativeTime(user.lastLoginAt)}
                                    {user.sessionCount > 0 && ` · ${user.sessionCount} device${user.sessionCount === 1 ? "" : "s"}`}
                                </TableCell>
                                <TableCell align="right"><UserStatusBadge user={user} /></TableCell>
                            </TableRow>
                        ))}
                        {visible.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={5} sx={{ py: 4, textAlign: "center", color: "text.secondary", borderBottom: 0 }}>
                                    No users match the filters
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </TableContainer>
        </>
    );
}
