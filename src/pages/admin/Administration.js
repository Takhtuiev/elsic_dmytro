import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, CircularProgress, Snackbar, Tab, Tabs } from "@mui/material";
import { apiFetch } from "../../shared/auth/api";
import { useAuth } from "../../shared/auth/AuthProvider";
import { PageHeader, StatTile } from "../../shared/ui/panels";
import { ADMIN_ROLE } from "./adminShared";
import UsersPanel from "./UsersPanel";
import UserDrawer from "./UserDrawer";
import AddUserDialog from "./AddUserDialog";
import RolesPanel from "./RolesPanel";

// Плитки статистики — они же быстрые фильтры таблицы пользователей
const FILTERS = {
    all: { label: "Users", test: () => true },
    active: { label: "Active", test: (u) => u.isActive },
    admins: { label: "Administrators", test: (u) => u.roles.includes(ADMIN_ROLE) },
    noAccess: { label: "Without access", test: (u) => u.isActive && u.permissions.length === 0, tone: "warning" },
    disabled: { label: "Disabled", test: (u) => !u.isActive }
};

export default function Administration() {
    const { user: me, hasPermission, refresh } = useAuth();
    const canManageUsers = hasPermission("users:manage");
    const canManageRoles = hasPermission("roles:manage");

    const [tab, setTab] = useState("users");
    const [filter, setFilter] = useState("all");
    const [users, setUsers] = useState(null);
    const [roles, setRoles] = useState([]);
    const [permissions, setPermissions] = useState([]);
    const [openUserId, setOpenUserId] = useState(null);
    const [adding, setAdding] = useState(false);
    const [message, setMessage] = useState(null);

    const notify = useCallback((text, severity = "success") => setMessage({ text, severity }), []);

    const loadRoles = useCallback(async () => {
        const [r, p] = await Promise.all([apiFetch("/admin/roles"), apiFetch("/admin/permissions")]);
        setRoles(r.roles);
        setPermissions(p.permissions);
    }, []);

    const loadUsers = useCallback(async () => {
        setUsers((await apiFetch("/admin/users")).users);
    }, []);

    useEffect(() => {
        Promise.all([loadRoles(), canManageUsers ? loadUsers() : setUsers([])])
            .catch((e) => notify(e.message, "error"));
    }, [loadRoles, loadUsers, canManageUsers, notify]);

    // Действия: при ошибке — сообщение, результат true/false
    const attempt = useCallback(async (fn, success) => {
        try {
            await fn();
            if (success) notify(success);
            return true;
        } catch (e) {
            notify(e.message, "error");
            return false;
        }
    }, [notify]);

    const replaceUser = useCallback((updated) => {
        setUsers((list) => list.map((u) => (u.id === updated.id ? updated : u)));
        if (updated.id === me?.id) refresh();
    }, [me?.id, refresh]);

    const actions = useMemo(() => ({
        update: (user, changes) => attempt(async () => {
            const { user: updated } = await apiFetch(`/admin/users/${user.id}`, { method: "PATCH", body: changes });
            replaceUser(updated);
            if (changes.roles) await loadRoles();
        }, "Saved"),
        setPassword: (user, password) => attempt(async () => {
            await apiFetch(`/admin/users/${user.id}/password`, { method: "POST", body: { password } });
            await loadUsers();
        }),
        revokeSessions: (user) => attempt(async () => {
            const { user: updated } = await apiFetch(`/admin/users/${user.id}/sessions/revoke`, { method: "POST" });
            replaceUser(updated);
        }, `${user.email} signed out everywhere`),
        remove: (user) => attempt(async () => {
            await apiFetch(`/admin/users/${user.id}`, { method: "DELETE" });
            setUsers((list) => list.filter((u) => u.id !== user.id));
            await loadRoles();
        }, `${user.email} deleted`),
        create: async (form) => {
            const { user } = await apiFetch("/admin/users", {
                method: "POST",
                body: { email: form.email, name: form.name, password: form.password || undefined, roles: form.roles }
            });
            setUsers((list) => [...list, user]);
            await loadRoles();
            notify(`${user.email} added`);
        },
        createRole: async (form) => {
            await apiFetch("/admin/roles", {
                method: "POST",
                body: { key: form.key, name: form.name, description: form.description, permissions: form.permissions }
            });
            await loadRoles();
            notify(`Role “${form.name || form.key}” created`);
        },
        updateRole: (role, changes) => attempt(async () => {
            await apiFetch(`/admin/roles/${role.key}`, { method: "PATCH", body: changes });
            await loadRoles();
            if (canManageUsers) await loadUsers();
            refresh();
        }, "Role saved"),
        deleteRole: (role) => attempt(async () => {
            await apiFetch(`/admin/roles/${role.key}`, { method: "DELETE" });
            await loadRoles();
            if (canManageUsers) await loadUsers();
        }, `Role “${role.name}” deleted`),
        openUser: (id) => { setTab("users"); setOpenUserId(id); }
    }), [attempt, replaceUser, loadRoles, loadUsers, notify, refresh, canManageUsers]);

    const activeTab = canManageUsers ? tab : "roles";
    const openUser = users?.find((u) => u.id === openUserId) || null;

    return (
        <Box sx={{ px: 2, py: { xs: 3, sm: 4 } }}>
            <PageHeader title="Administration" subtitle="Users, roles and permissions" />

            {canManageUsers && users && (
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(3, 1fr)", md: "repeat(5, 1fr)" }, gap: 1.25, mb: 2.5 }}>
                    {Object.entries(FILTERS).map(([key, f], index) => (
                        <StatTile
                            key={key}
                            sx={index === 0 ? { gridColumn: { xs: "span 2", sm: "auto" } } : undefined}
                            label={f.label}
                            value={users.filter(f.test).length}
                            tone={f.tone && users.some(f.test) ? f.tone : undefined}
                            active={activeTab === "users" && filter === key}
                            onClick={() => { setTab("users"); setFilter(key); }}
                        />
                    ))}
                </Box>
            )}

            <Tabs value={activeTab} onChange={(e, value) => setTab(value)} sx={{ mb: 2, borderBottom: 1, borderColor: "divider", minHeight: 40 }}>
                {canManageUsers && <Tab value="users" label="Users" sx={{ textTransform: "none", minHeight: 40 }} />}
                <Tab value="roles" label="Roles & permissions" sx={{ textTransform: "none", minHeight: 40 }} />
            </Tabs>

            {!users ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}><CircularProgress size={26} /></Box>
            ) : activeTab === "users" ? (
                <UsersPanel
                    users={users}
                    roles={roles}
                    meId={me?.id}
                    filter={FILTERS[filter].test}
                    onAdd={() => setAdding(true)}
                    onOpen={setOpenUserId}
                />
            ) : (
                <RolesPanel roles={roles} permissions={permissions} users={users} canManage={canManageRoles} actions={actions} />
            )}

            {openUser && (
                <UserDrawer
                    user={openUser}
                    roles={roles}
                    isMe={openUser.id === me?.id}
                    actions={actions}
                    onClose={() => setOpenUserId(null)}
                />
            )}
            {adding && <AddUserDialog roles={roles} onClose={() => setAdding(false)} onCreate={actions.create} />}

            <Snackbar open={Boolean(message)} autoHideDuration={4000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <Alert severity={message?.severity || "success"} onClose={() => setMessage(null)} variant="filled">{message?.text}</Alert>
            </Snackbar>
        </Box>
    );
}
