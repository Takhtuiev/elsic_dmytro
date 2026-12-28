import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Switch, TextField, Tooltip, Typography
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/Add";
import { displayName, permissionHint, permissionTitle } from "../../shared/auth/format";
import { errorText } from "../../shared/i18n/errorText";
import { ConfirmDialog, ListRow, Panel, StatusBadge, UserAvatar } from "../../shared/ui/panels";

const KEY_RE = /^[a-z][a-z0-9_-]{1,39}$/;

// Права роли: переключатель на каждое право
function PermissionSwitches({ permissions, value, onToggle, disabled }) {
    return permissions.map((p) => (
        <ListRow
            key={p.key}
            title={permissionTitle(p.key, p.description)}
            subtitle={permissionHint(p.key, p.description)}
            badge={<Typography component="span" sx={{ fontSize: "0.72rem", color: "text.disabled", fontFamily: "monospace" }}>{p.key}</Typography>}
            action={(
                <Switch
                    checked={value.includes(p.key)}
                    disabled={disabled}
                    onChange={(e) => onToggle(p.key, e.target.checked)}
                    slotProps={{ input: { "aria-label": p.key } }}
                />
            )}
        />
    ));
}

function NewRoleDialog({ permissions, onClose, onCreate }) {
    const { t } = useTranslation();
    const [form, setForm] = useState({ key: "", name: "", description: "", permissions: [] });
    const [error, setError] = useState("");
    const set = (field, value) => { setForm((f) => ({ ...f, [field]: value })); setError(""); };

    const submit = async (event) => {
        event.preventDefault();
        if (!KEY_RE.test(form.key)) return setError(t("errors.role_key"));
        try {
            await onCreate(form);
            onClose();
        } catch (e) {
            setError(errorText(e));
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
            <Box component="form" onSubmit={submit} noValidate>
                <DialogTitle sx={{ fontSize: "1.1rem", fontWeight: 700 }}>{t("admin.newRole")}</DialogTitle>
                <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <Box sx={{ display: "grid", gridTemplateColumns: { sm: "1fr 1fr" }, gap: 1.5, pt: 0.75 }}>
                        <TextField
                            label={t("admin.roleName")} size="small" autoFocus value={form.name}
                            onChange={(e) => {
                                const name = e.target.value;
                                const auto = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
                                setForm((f) => ({ ...f, name, key: f.key && f.key !== f.autoKey ? f.key : auto, autoKey: auto }));
                                setError("");
                            }}
                        />
                        <TextField
                            label={t("admin.key")} size="small" value={form.key}
                            onChange={(e) => set("key", e.target.value.toLowerCase())}
                            helperText={t("admin.keyHint")}
                            slotProps={{ htmlInput: { style: { fontFamily: "monospace" } } }}
                        />
                    </Box>
                    <TextField label={t("admin.description")} size="small" value={form.description} onChange={(e) => set("description", e.target.value)} />
                    <Box>
                        <PermissionSwitches
                            permissions={permissions}
                            value={form.permissions}
                            onToggle={(key, on) => set("permissions", on ? [...form.permissions, key] : form.permissions.filter((k) => k !== key))}
                        />
                    </Box>
                    {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={onClose} sx={{ textTransform: "none" }}>{t("common.cancel")}</Button>
                    <Button type="submit" variant="contained" disabled={!form.key} sx={{ textTransform: "none" }}>{t("admin.createRole")}</Button>
                </DialogActions>
            </Box>
        </Dialog>
    );
}

function RoleEditor({ role, permissions, members, canManage, actions }) {
    const { t } = useTranslation();
    const [form, setForm] = useState({ name: role.name, description: role.description });
    const [confirmDelete, setConfirmDelete] = useState(false);
    useEffect(() => setForm({ name: role.name, description: role.description }), [role.key, role.name, role.description]);
    const changed = form.name !== role.name || form.description !== role.description;
    const editable = canManage;

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <Panel
                title={t("admin.role")}
                action={editable && !role.isSystem && !role.isDefault && (
                    <Button size="small" color="error" onClick={() => setConfirmDelete(true)} sx={{ textTransform: "none" }}>{t("admin.deleteRole")}</Button>
                )}
            >
                <Box sx={{ display: "grid", gridTemplateColumns: { sm: "1fr 1fr" }, gap: 1.5 }}>
                    <TextField label={t("admin.roleName")} size="small" value={form.name} disabled={!editable} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    <TextField label={t("admin.key")} size="small" value={role.key} disabled slotProps={{ htmlInput: { style: { fontFamily: "monospace" } } }} />
                    <TextField
                        label={t("admin.description")} size="small" value={form.description} disabled={!editable}
                        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                        sx={{ gridColumn: { sm: "1 / -1" } }}
                    />
                </Box>
                {changed && (
                    <Box sx={{ display: "flex", gap: 1, mt: 1.5 }}>
                        <Button variant="contained" size="small" onClick={() => actions.updateRole(role, form)} sx={{ textTransform: "none" }}>{t("common.save")}</Button>
                        <Button size="small" onClick={() => setForm({ name: role.name, description: role.description })} sx={{ textTransform: "none" }}>{t("common.reset")}</Button>
                    </Box>
                )}
            </Panel>

            <Panel
                title={t("admin.permissions")}
                description={role.locked
                    ? t("admin.adminsHaveAll")
                    : role.isDefault ? t("admin.defaultRole") : undefined}
            >
                <PermissionSwitches
                    permissions={permissions}
                    value={role.permissions}
                    disabled={!editable || role.locked}
                    onToggle={(key, on) => actions.updateRole(role, {
                        permissions: on ? [...role.permissions, key] : role.permissions.filter((k) => k !== key)
                    })}
                />
            </Panel>

            <Panel title={t("admin.members", { n: members.length })}>
                {members.length === 0 ? (
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>{t("admin.noMembers")}</Typography>
                ) : (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                        {members.map((u) => (
                            <Tooltip key={u.id} title={u.email}>
                                <Box
                                    component="button"
                                    type="button"
                                    onClick={() => actions.openUser(u.id)}
                                    sx={{
                                        display: "inline-flex", alignItems: "center", gap: 0.75, pl: 0.4, pr: 1.25, py: 0.4,
                                        font: "inherit", fontSize: "0.82rem", color: "text.primary", cursor: "pointer",
                                        border: "1px solid", borderColor: "divider", borderRadius: 99, bgcolor: "transparent",
                                        "&:hover": { borderColor: "primary.main" }
                                    }}
                                >
                                    <UserAvatar user={u} size={22} />
                                    {displayName(u)}
                                </Box>
                            </Tooltip>
                        ))}
                    </Box>
                )}
            </Panel>

            <ConfirmDialog
                open={confirmDelete}
                title={t("admin.deleteRoleTitle", { name: role.name })}
                text={t("admin.deleteRoleText", { count: role.userCount })}
                confirmLabel={t("admin.deleteRole")}
                onClose={() => setConfirmDelete(false)}
                onConfirm={async () => { setConfirmDelete(false); await actions.deleteRole(role); }}
            />
        </Box>
    );
}

export default function RolesPanel({ roles, permissions, users, canManage, actions }) {
    const { t } = useTranslation();
    const [selectedKey, setSelectedKey] = useState(roles[0]?.key);
    const [creating, setCreating] = useState(false);
    const selected = roles.find((r) => r.key === selectedKey) || roles[0];

    return (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "280px minmax(0, 1fr)" }, gap: 2, alignItems: "start" }}>
            <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
                {roles.map((role) => {
                    const active = role.key === selected?.key;
                    return (
                        <Box
                            key={role.key}
                            component="button"
                            type="button"
                            onClick={() => setSelectedKey(role.key)}
                            sx={(theme) => ({
                                display: "block", width: "100%", textAlign: "left", font: "inherit", color: "inherit",
                                px: 2, py: 1.25, border: 0, borderBottom: "1px solid", borderColor: "divider", cursor: "pointer",
                                borderLeft: "3px solid", borderLeftColor: active ? theme.palette.primary.main : "transparent",
                                bgcolor: active ? alpha(theme.palette.primary.main, 0.06) : "transparent",
                                "&:hover": { bgcolor: active ? alpha(theme.palette.primary.main, 0.08) : theme.palette.action.hover }
                            })}
                        >
                            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                                <Typography sx={{ fontSize: "0.9rem", fontWeight: 600 }}>{role.name}</Typography>
                                {role.isDefault && <StatusBadge>{t("admin.default")}</StatusBadge>}
                                {role.locked && <StatusBadge tone="primary">{t("admin.fullAccess")}</StatusBadge>}
                            </Box>
                            <Typography sx={{ fontSize: "0.76rem", color: "text.secondary" }}>
                                {t("admin.usersCount", { count: role.userCount })} · {t("admin.permissionsCount", { count: role.permissions.length })}
                            </Typography>
                        </Box>
                    );
                })}
                {canManage && (
                    <Box sx={{ p: 1.25 }}>
                        <Button fullWidth startIcon={<AddIcon />} onClick={() => setCreating(true)} sx={{ textTransform: "none", justifyContent: "flex-start" }}>
                            {t("admin.newRole")}
                        </Button>
                    </Box>
                )}
            </Paper>

            {selected && (
                <RoleEditor
                    key={selected.key}
                    role={selected}
                    permissions={permissions}
                    members={users.filter((u) => u.roles.includes(selected.key))}
                    canManage={canManage}
                    actions={actions}
                />
            )}

            {creating && (
                <NewRoleDialog
                    permissions={permissions}
                    onClose={() => setCreating(false)}
                    onCreate={async (form) => {
                        await actions.createRole(form);
                        setSelectedKey(form.key);
                    }}
                />
            )}
        </Box>
    );
}
