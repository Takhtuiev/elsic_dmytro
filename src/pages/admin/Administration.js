import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, CircularProgress, Snackbar, Tab, Tabs } from "@mui/material";
import { apiFetch } from "../../shared/auth/api";
import { errorText } from "../../shared/i18n/errorText";
import { useAuth } from "../../shared/auth/AuthProvider";
import { PageHeader } from "../../shared/ui/panels";
import UsersPanel from "./UsersPanel";
import UserDrawer from "./UserDrawer";
import RolesPanel from "./RolesPanel";

const tabSx = { textTransform: "none", minHeight: 36, py: 0.75, px: 1.5, minWidth: 0 };

export default function Administration() {
    const { t } = useTranslation();
    const { user: me, hasPermission, refresh } = useAuth();
    const canManageUsers = hasPermission("users:manage");
    const canManageRoles = hasPermission("roles:manage");

    const [tab, setTab] = useState("users");
    const [users, setUsers] = useState(null);
    const [roles, setRoles] = useState([]);
    const [permissions, setPermissions] = useState([]);
    const [openUserId, setOpenUserId] = useState(null);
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
            .catch((e) => notify(errorText(e), "error"));
    }, [loadRoles, loadUsers, canManageUsers, notify]);

    // Действия: при ошибке — сообщение, результат true/false
    const attempt = useCallback(async (fn, success) => {
        try {
            await fn();
            if (success) notify(success);
            return true;
        } catch (e) {
            notify(errorText(e), "error");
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
        }, t("admin.saved")),
        setPassword: (user, password) => attempt(async () => {
            await apiFetch(`/admin/users/${user.id}/password`, { method: "POST", body: { password } });
            await loadUsers();
        }),
        revokeSessions: (user) => attempt(async () => {
            const { user: updated } = await apiFetch(`/admin/users/${user.id}/sessions/revoke`, { method: "POST" });
            replaceUser(updated);
        }, t("admin.signedOutEverywhere", { email: user.email })),
        remove: (user) => attempt(async () => {
            await apiFetch(`/admin/users/${user.id}`, { method: "DELETE" });
            setUsers((list) => list.filter((u) => u.id !== user.id));
            await loadRoles();
        }, t("admin.userDeleted", { email: user.email })),
        createRole: async (form) => {
            await apiFetch("/admin/roles", {
                method: "POST",
                body: { key: form.key, name: form.name, description: form.description, permissions: form.permissions }
            });
            await loadRoles();
            notify(t("admin.roleCreated", { name: form.name || form.key }));
        },
        updateRole: (role, changes) => attempt(async () => {
            await apiFetch(`/admin/roles/${role.key}`, { method: "PATCH", body: changes });
            await loadRoles();
            if (canManageUsers) await loadUsers();
            refresh();
        }, t("admin.roleSaved")),
        deleteRole: (role) => attempt(async () => {
            await apiFetch(`/admin/roles/${role.key}`, { method: "DELETE" });
            await loadRoles();
            if (canManageUsers) await loadUsers();
        }, t("admin.roleDeleted", { name: role.name })),
        openUser: (id) => { setTab("users"); setOpenUserId(id); }
    }), [attempt, replaceUser, loadRoles, loadUsers, notify, refresh, canManageUsers, t]);

    const activeTab = canManageUsers ? tab : "roles";
    const openUser = users?.find((u) => u.id === openUserId) || null;

    return (
        <Box sx={{ px: 2, py: { xs: 2, sm: 3 } }}>
            <PageHeader title={t("nav.administration")} />

            <Tabs value={activeTab} onChange={(e, value) => setTab(value)} sx={{ mb: 1.5, borderBottom: 1, borderColor: "divider", minHeight: 36 }}>
                {canManageUsers && <Tab value="users" label={`${t("admin.users")}${users ? ` · ${users.length}` : ""}`} sx={tabSx} />}
                <Tab value="roles" label={`${t("admin.roles")}${roles.length ? ` · ${roles.length}` : ""}`} sx={tabSx} />
            </Tabs>

            {!users ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}><CircularProgress size={26} /></Box>
            ) : activeTab === "users" ? (
                <UsersPanel users={users} roles={roles} meId={me?.id} onOpen={setOpenUserId} />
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

            <Snackbar open={Boolean(message)} autoHideDuration={4000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <Alert severity={message?.severity || "success"} onClose={() => setMessage(null)} variant="filled">{message?.text}</Alert>
            </Snackbar>
        </Box>
    );
}
