import React, { useCallback, useEffect, useState } from "react";
import {
    Alert, Avatar, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent,
    DialogTitle, IconButton, MenuItem, Paper, Select, Snackbar, Switch, Tab, Table, TableBody, TableCell,
    TableContainer, TableHead, TableRow, Tabs, TextField, Tooltip, Typography
} from "@mui/material";
import KeyIcon from "@mui/icons-material/KeyOutlined";
import DeleteIcon from "@mui/icons-material/DeleteOutline";
import AddIcon from "@mui/icons-material/Add";
import { apiFetch } from "../shared/auth/api";
import { useAuth } from "../shared/auth/AuthProvider";

const PASSWORD_MIN_LENGTH = 8;

const formatDate = (value) => (value ? new Date(value).toLocaleString() : "—");

const headSx = { fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "text.secondary", whiteSpace: "nowrap" };

// --- Пользователи -----------------------------------------------------------

function SetPasswordDialog({ user, onClose, onDone }) {
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");

    const submit = async () => {
        if (password.length < PASSWORD_MIN_LENGTH) return setError(`At least ${PASSWORD_MIN_LENGTH} characters`);
        try {
            await apiFetch(`/admin/users/${user.id}/password`, { method: "POST", body: { password } });
            onDone(`Password set for ${user.email}`);
        } catch (e) {
            setError(e.message);
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
            <DialogTitle sx={{ fontSize: "1.05rem" }}>Set password</DialogTitle>
            <DialogContent>
                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mb: 2 }}>
                    {user.email} will be signed out on all devices.
                </Typography>
                <TextField
                    autoFocus fullWidth size="small" type="text" label="New password"
                    value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }}
                    error={Boolean(error)} helperText={error || `At least ${PASSWORD_MIN_LENGTH} characters`}
                />
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} sx={{ textTransform: "none" }}>Cancel</Button>
                <Button variant="contained" onClick={submit} sx={{ textTransform: "none" }}>Set password</Button>
            </DialogActions>
        </Dialog>
    );
}

function UsersTab({ roles, notify }) {
    const { user: me, refresh } = useAuth();
    const [users, setUsers] = useState(null);
    const [passwordFor, setPasswordFor] = useState(null);

    const load = useCallback(async () => {
        try {
            setUsers((await apiFetch("/admin/users")).users);
        } catch (e) {
            notify(e.message, "error");
        }
    }, [notify]);

    useEffect(() => { load(); }, [load]);

    const update = async (user, changes) => {
        try {
            const { user: updated } = await apiFetch(`/admin/users/${user.id}`, { method: "PATCH", body: changes });
            setUsers((list) => list.map((u) => (u.id === updated.id ? updated : u)));
            if (updated.id === me.id) refresh();
        } catch (e) {
            notify(e.message, "error");
        }
    };

    const remove = async (user) => {
        if (!window.confirm(`Delete ${user.email}? This cannot be undone.`)) return;
        try {
            await apiFetch(`/admin/users/${user.id}`, { method: "DELETE" });
            setUsers((list) => list.filter((u) => u.id !== user.id));
            notify(`${user.email} deleted`);
        } catch (e) {
            notify(e.message, "error");
        }
    };

    if (!users) return <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}><CircularProgress size={26} /></Box>;

    return (
        <>
            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={headSx}>User</TableCell>
                            <TableCell sx={headSx}>Roles</TableCell>
                            <TableCell sx={headSx} align="center">Active</TableCell>
                            <TableCell sx={headSx}>Last sign-in</TableCell>
                            <TableCell sx={headSx} align="right" />
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {users.map((user) => {
                            const isMe = user.id === me.id;
                            return (
                                <TableRow key={user.id} hover sx={{ opacity: user.isActive ? 1 : 0.55 }}>
                                    <TableCell>
                                        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 220 }}>
                                            <Avatar src={user.avatarUrl || undefined} sx={{ width: 30, height: 30, fontSize: 13, bgcolor: "primary.main" }}>
                                                {(user.name || user.email).charAt(0).toUpperCase()}
                                            </Avatar>
                                            <Box sx={{ minWidth: 0 }}>
                                                <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }} noWrap>
                                                    {user.name || "—"}{isMe && <Typography component="span" sx={{ fontSize: "0.75rem", color: "text.secondary" }}> (you)</Typography>}
                                                </Typography>
                                                <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }} noWrap>
                                                    {user.email}{user.googleLinked ? " · Google" : ""}{user.hasPassword ? " · password" : ""}
                                                </Typography>
                                            </Box>
                                        </Box>
                                    </TableCell>
                                    <TableCell sx={{ minWidth: 200 }}>
                                        <Select
                                            multiple
                                            size="small"
                                            value={user.roles}
                                            onChange={(e) => update(user, { roles: e.target.value })}
                                            renderValue={(selected) => (
                                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                                                    {selected.map((key) => <Chip key={key} label={roles.find((r) => r.key === key)?.name || key} size="small" />)}
                                                </Box>
                                            )}
                                            sx={{ minWidth: 180, "& .MuiSelect-select": { py: 0.6 } }}
                                        >
                                            {roles.map((role) => (
                                                <MenuItem key={role.key} value={role.key} dense>
                                                    <Checkbox size="small" checked={user.roles.includes(role.key)} sx={{ p: 0.5, mr: 1 }} />
                                                    {role.name}
                                                </MenuItem>
                                            ))}
                                        </Select>
                                    </TableCell>
                                    <TableCell align="center">
                                        <Switch
                                            size="small"
                                            checked={user.isActive}
                                            disabled={isMe}
                                            onChange={(e) => update(user, { isActive: e.target.checked })}
                                            slotProps={{ input: { "aria-label": `${user.email} active` } }}
                                        />
                                    </TableCell>
                                    <TableCell sx={{ fontSize: "0.8rem", color: "text.secondary", whiteSpace: "nowrap" }}>{formatDate(user.lastLoginAt)}</TableCell>
                                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                                        <Tooltip title="Set password">
                                            <IconButton size="small" onClick={() => setPasswordFor(user)}><KeyIcon fontSize="small" /></IconButton>
                                        </Tooltip>
                                        <Tooltip title={isMe ? "You cannot delete yourself" : "Delete user"}>
                                            <span>
                                                <IconButton size="small" color="error" disabled={isMe} onClick={() => remove(user)}><DeleteIcon fontSize="small" /></IconButton>
                                            </span>
                                        </Tooltip>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </TableContainer>
            {passwordFor && (
                <SetPasswordDialog
                    user={passwordFor}
                    onClose={() => setPasswordFor(null)}
                    onDone={(text) => { setPasswordFor(null); notify(text); }}
                />
            )}
        </>
    );
}

// --- Роли --------------------------------------------------------------------

function NewRoleForm({ onCreated, notify }) {
    const [form, setForm] = useState({ key: "", name: "" });

    const submit = async (event) => {
        event.preventDefault();
        try {
            await apiFetch("/admin/roles", { method: "POST", body: { ...form, permissions: [] } });
            setForm({ key: "", name: "" });
            onCreated();
        } catch (e) {
            notify(e.message, "error");
        }
    };

    return (
        <Box component="form" onSubmit={submit} sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2, alignItems: "flex-start" }}>
            <TextField
                size="small" label="Key" placeholder="e.g. viewer" value={form.key}
                onChange={(e) => setForm((f) => ({ ...f, key: e.target.value.toLowerCase() }))}
                helperText="a–z, 0–9, - or _"
                sx={{ width: 170 }}
            />
            <TextField size="small" label="Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} sx={{ width: 220 }} />
            <Button type="submit" variant="outlined" startIcon={<AddIcon />} disabled={!form.key} sx={{ textTransform: "none", height: 40 }}>
                Add role
            </Button>
        </Box>
    );
}

function RolesTab({ roles, permissions, reload, notify, canManage }) {
    const togglePermission = async (role, permission, checked) => {
        const next = checked ? [...role.permissions, permission] : role.permissions.filter((p) => p !== permission);
        try {
            await apiFetch(`/admin/roles/${role.key}`, { method: "PATCH", body: { permissions: next } });
            reload();
        } catch (e) {
            notify(e.message, "error");
        }
    };

    const remove = async (role) => {
        if (!window.confirm(`Delete role "${role.name}"? ${role.userCount} user(s) will lose it.`)) return;
        try {
            await apiFetch(`/admin/roles/${role.key}`, { method: "DELETE" });
            reload();
        } catch (e) {
            notify(e.message, "error");
        }
    };

    return (
        <>
            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell sx={headSx}>Role</TableCell>
                            <TableCell sx={headSx} align="center">Users</TableCell>
                            {permissions.map((p) => (
                                <TableCell key={p.key} sx={headSx} align="center">
                                    <Tooltip title={p.description}><span>{p.key}</span></Tooltip>
                                </TableCell>
                            ))}
                            <TableCell sx={headSx} />
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {roles.map((role) => (
                            <TableRow key={role.key} hover>
                                <TableCell>
                                    <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>
                                        {role.name}
                                        {role.isDefault && <Chip label="default" size="small" sx={{ ml: 1, height: 18, fontSize: "0.68rem" }} />}
                                    </Typography>
                                    <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>{role.key}{role.description ? ` · ${role.description}` : ""}</Typography>
                                </TableCell>
                                <TableCell align="center" sx={{ fontSize: "0.85rem" }}>{role.userCount}</TableCell>
                                {permissions.map((p) => (
                                    <TableCell key={p.key} align="center" sx={{ py: 0 }}>
                                        <Checkbox
                                            size="small"
                                            checked={role.permissions.includes(p.key)}
                                            disabled={!canManage || role.locked}
                                            onChange={(e) => togglePermission(role, p.key, e.target.checked)}
                                            slotProps={{ input: { "aria-label": `${role.name}: ${p.key}` } }}
                                        />
                                    </TableCell>
                                ))}
                                <TableCell align="right">
                                    {canManage && !role.isSystem && !role.isDefault && (
                                        <Tooltip title="Delete role">
                                            <IconButton size="small" color="error" onClick={() => remove(role)}><DeleteIcon fontSize="small" /></IconButton>
                                        </Tooltip>
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>
            {canManage && <NewRoleForm onCreated={reload} notify={notify} />}
        </>
    );
}

// --- Страница ----------------------------------------------------------------

export default function Administration() {
    const { hasPermission } = useAuth();
    const [tab, setTab] = useState("users");
    const [roles, setRoles] = useState([]);
    const [permissions, setPermissions] = useState([]);
    const [message, setMessage] = useState(null);

    const notify = useCallback((text, severity = "success") => setMessage({ text, severity }), []);

    const loadRoles = useCallback(async () => {
        try {
            const [r, p] = await Promise.all([apiFetch("/admin/roles"), apiFetch("/admin/permissions")]);
            setRoles(r.roles);
            setPermissions(p.permissions);
        } catch (e) {
            notify(e.message, "error");
        }
    }, [notify]);

    useEffect(() => { loadRoles(); }, [loadRoles]);

    const canManageUsers = hasPermission("users:manage");
    const canManageRoles = hasPermission("roles:manage");
    const activeTab = canManageUsers ? tab : "roles";

    return (
        <Box sx={{ px: 2, py: { xs: 3, sm: 4 } }}>
            <Typography component="h1" sx={{ fontSize: "1.4rem", fontWeight: 700, mb: 1 }}>Administration</Typography>
            <Tabs value={activeTab} onChange={(e, value) => setTab(value)} sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
                {canManageUsers && <Tab value="users" label="Users" sx={{ textTransform: "none" }} />}
                <Tab value="roles" label="Roles & permissions" sx={{ textTransform: "none" }} />
            </Tabs>
            {activeTab === "users"
                ? <UsersTab roles={roles} notify={notify} />
                : <RolesTab roles={roles} permissions={permissions} reload={loadRoles} notify={notify} canManage={canManageRoles} />}
            <Snackbar open={Boolean(message)} autoHideDuration={4000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <Alert severity={message?.severity || "success"} onClose={() => setMessage(null)} variant="filled">{message?.text}</Alert>
            </Snackbar>
        </Box>
    );
}
