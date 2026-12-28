import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Alert, Box, Button, Divider, Drawer, IconButton, Switch, Tooltip, Typography
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import { displayName } from "../../shared/auth/format";
import { formatDate, relativeTime } from "../../shared/i18n/format";
import { ConfirmDialog, MetaRow, SectionTitle, UserAvatar } from "../../shared/ui/panels";
import PasswordField, { PASSWORD_MIN_LENGTH } from "../../shared/ui/PasswordField";
import { generatePassword, RoleChecklist, sameSet, UserStatusBadge } from "./adminShared";

const Section = ({ title, children, action }) => (
    <Box sx={{ px: 2.5, py: 2 }}>
        <SectionTitle action={action}>{title}</SectionTitle>
        <Box sx={{ mt: 1.25 }}>{children}</Box>
    </Box>
);

function PasswordSection({ user, actions }) {
    const { t } = useTranslation();
    const [password, setPassword] = useState("");
    const [result, setResult] = useState(null);

    const save = async () => {
        if (password.length < PASSWORD_MIN_LENGTH) return setResult({ type: "error", text: t("common.minChars", { count: PASSWORD_MIN_LENGTH }) });
        const ok = await actions.setPassword(user, password);
        if (ok) {
            setResult({ type: "success", text: t("admin.passwordSetNote") });
            setPassword("");
        }
    };

    return (
        <Section title={t("common.password")}>
            <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", mb: 1.25 }}>
                {user.hasPassword ? t("admin.hasPassword") : t("admin.noPassword")}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                <PasswordField
                    label={t("account.newPassword")}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setResult(null); }}
                    autoComplete="new-password"
                    sx={{ flex: 1 }}
                />
                <Tooltip title={t("admin.generate")}>
                    <IconButton onClick={() => { setPassword(generatePassword()); setResult(null); }} sx={{ mt: 0.25 }}>
                        <AutorenewIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
                <Button variant="outlined" onClick={save} disabled={!password} sx={{ textTransform: "none", height: 40 }}>{t("admin.setButton")}</Button>
            </Box>
            {result && <Alert severity={result.type} sx={{ mt: 1, py: 0 }}>{result.text}</Alert>}
        </Section>
    );
}

export default function UserDrawer({ user, roles, isMe, actions, onClose }) {
    const { t } = useTranslation();
    const [selectedRoles, setSelectedRoles] = useState(user?.roles ?? []);
    const [confirm, setConfirm] = useState(null);

    useEffect(() => { setSelectedRoles(user?.roles ?? []); }, [user?.id, user?.roles]);

    if (!user) return null;
    const rolesChanged = !sameSet(selectedRoles, user.roles);

    return (
        <Drawer
            anchor="right"
            open
            onClose={onClose}
            slotProps={{ paper: { sx: { width: { xs: "100%", sm: 440 } } } }}
        >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2.5, py: 2 }}>
                <UserAvatar user={user} size={52} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: "1.05rem" }} noWrap>{displayName(user)}</Typography>
                        <UserStatusBadge user={user} />
                    </Box>
                    <Typography sx={{ fontSize: "0.82rem", color: "text.secondary" }} noWrap>
                        {user.email}{isMe ? ` · ${t("admin.you")}` : ""}
                    </Typography>
                </Box>
                <IconButton onClick={onClose} aria-label={t("common.close")}><CloseIcon /></IconButton>
            </Box>
            <Divider />

            <Box sx={{ overflowY: "auto", flex: 1 }}>
                <Section
                    title={t("admin.roles")}
                    action={rolesChanged && (
                        <Box sx={{ display: "flex", gap: 0.5 }}>
                            <Button size="small" onClick={() => setSelectedRoles(user.roles)} sx={{ textTransform: "none" }}>{t("common.reset")}</Button>
                            <Button size="small" variant="contained" onClick={() => actions.update(user, { roles: selectedRoles })} sx={{ textTransform: "none" }}>
                                {t("common.save")}
                            </Button>
                        </Box>
                    )}
                >
                    <RoleChecklist roles={roles} value={selectedRoles} onChange={setSelectedRoles} />
                </Section>

                <Section title={t("admin.account")}>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                        <Box>
                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>{t("admin.enabled")}</Typography>
                            <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>
                                {isMe ? t("admin.cannotDisableSelf") : t("admin.disabledHint")}
                            </Typography>
                        </Box>
                        <Switch
                            checked={user.isActive}
                            disabled={isMe}
                            onChange={(e) => actions.update(user, { isActive: e.target.checked })}
                            slotProps={{ input: { "aria-label": t("admin.enabled") } }}
                        />
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, mt: 1.5 }}>
                        <Box>
                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>{t("admin.signedInOn", { count: user.sessionCount })}</Typography>
                            <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>
                                {isMe ? t("admin.signOutOwn") : t("admin.signOutUser")}
                            </Typography>
                        </Box>
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={user.sessionCount === 0 || (isMe && user.sessionCount <= 1)}
                            onClick={() => actions.revokeSessions(user)}
                            sx={{ textTransform: "none", whiteSpace: "nowrap" }}
                        >
                            {t("admin.signOutEverywhere")}
                        </Button>
                    </Box>
                </Section>

                <PasswordSection key={user.id} user={user} actions={actions} />

                <Section title={t("admin.details")}>
                    <MetaRow label={t("common.memberSince")}>{formatDate(user.createdAt)}</MetaRow>
                    <MetaRow label={t("common.lastActive")}>{relativeTime(user.lastActiveAt)}</MetaRow>
                    <MetaRow label={t("common.lastSignIn")}>{relativeTime(user.lastLoginAt)}</MetaRow>
                    <MetaRow label={t("common.email")}>{user.emailVerified ? t("common.verified") : t("common.notVerified")}</MetaRow>
                    <MetaRow label={t("admin.signInMethod")}>
                        {[user.hasPassword && t("common.password"), user.googleLinked && "Google"].filter(Boolean).join(", ") || t("admin.none")}
                    </MetaRow>
                    <MetaRow label={t("admin.permissions")}>{user.permissions.length}</MetaRow>
                </Section>

                {!isMe && (
                    <Section title={t("admin.danger")}>
                        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                            <Typography sx={{ fontSize: "0.8rem", color: "text.secondary" }}>
                                {t("admin.deleteHint")}
                            </Typography>
                            <Button color="error" variant="outlined" size="small" onClick={() => setConfirm("delete")} sx={{ textTransform: "none", whiteSpace: "nowrap" }}>
                                {t("admin.deleteUser")}
                            </Button>
                        </Box>
                    </Section>
                )}
            </Box>

            <ConfirmDialog
                open={confirm === "delete"}
                title={t("admin.deleteUserTitle")}
                text={t("admin.deleteUserText", { email: user.email })}
                confirmLabel={t("common.delete")}
                onClose={() => setConfirm(null)}
                onConfirm={async () => {
                    setConfirm(null);
                    if (await actions.remove(user)) onClose();
                }}
            />
        </Drawer>
    );
}
