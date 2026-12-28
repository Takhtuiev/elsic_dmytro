import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Chip, CircularProgress, Collapse, TextField, Typography } from "@mui/material";
import LogoutIcon from "@mui/icons-material/LogoutOutlined";
import KeyIcon from "@mui/icons-material/KeyOutlined";
import GoogleIcon from "@mui/icons-material/Google";
import ComputerIcon from "@mui/icons-material/ComputerOutlined";
import PhoneIcon from "@mui/icons-material/PhoneIphoneOutlined";
import CheckIcon from "@mui/icons-material/CheckCircleOutline";
import LockIcon from "@mui/icons-material/LockOutlined";
import { apiFetch } from "../../shared/auth/api";
import { useAuth, useProviders } from "../../shared/auth/AuthProvider";
import {
    describeUserAgent, displayName, permissionHint, permissionTitle
} from "../../shared/auth/format";
import { errorText } from "../../shared/i18n/errorText";
import { formatDate, relativeTime } from "../../shared/i18n/format";
import { ListRow, MetaRow, PageHeader, Panel, StatusBadge, UserAvatar } from "../../shared/ui/panels";
import PasswordField, { PASSWORD_MIN_LENGTH } from "../../shared/ui/PasswordField";

// --- Сводка слева --------------------------------------------------------------

function Summary({ user }) {
    const { t } = useTranslation();
    return (
        <Panel sx={{ position: { md: "sticky" }, top: { md: 16 } }}>
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 1, pb: 2 }}>
                <UserAvatar user={user} size={72} />
                <Box sx={{ minWidth: 0, maxWidth: "100%" }}>
                    <Typography sx={{ fontWeight: 700, fontSize: "1.05rem" }} noWrap>{displayName(user)}</Typography>
                    <Typography sx={{ fontSize: "0.82rem", color: "text.secondary" }} noWrap>{user.email}</Typography>
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 0.5 }}>
                    {user.roles.map((role) => <Chip key={role} label={role} size="small" variant="outlined" />)}
                </Box>
            </Box>
            <MetaRow label={t("common.memberSince")}>{formatDate(user.createdAt)}</MetaRow>
            <MetaRow label={t("common.lastSignIn")}>{relativeTime(user.lastLoginAt)}</MetaRow>
            <MetaRow label={t("account.activeDevices")}>{user.sessionCount ?? "—"}</MetaRow>
        </Panel>
    );
}

// --- Профиль -------------------------------------------------------------------

function ProfilePanel({ user, updateProfile }) {
    const { t } = useTranslation();
    const [name, setName] = useState(user.name || "");
    const [status, setStatus] = useState(null);
    const changed = name.trim() !== (user.name || "");

    const save = async (event) => {
        event.preventDefault();
        try {
            await updateProfile({ name });
            setStatus({ type: "success", text: t("account.profileSaved") });
        } catch (e) {
            setStatus({ type: "error", text: errorText(e) });
        }
    };

    return (
        <Panel title={t("account.profile")}>
            <Box component="form" onSubmit={save} sx={{ display: "grid", gridTemplateColumns: { sm: "1fr 1fr" }, gap: 1.5 }}>
                <TextField label={t("common.name")} size="small" value={name} onChange={(e) => { setName(e.target.value); setStatus(null); }} />
                <TextField
                    label={t("common.email")}
                    size="small"
                    value={user.email}
                    disabled
                    helperText={user.emailVerified ? t("common.verified") : t("common.notVerified")}
                />
                <Box sx={{ gridColumn: { sm: "1 / -1" }, display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Button type="submit" variant="contained" disabled={!changed} sx={{ textTransform: "none" }}>{t("common.save")}</Button>
                    {status && <Typography sx={{ fontSize: "0.85rem", color: `${status.type}.main` }}>{status.text}</Typography>}
                </Box>
            </Box>
        </Panel>
    );
}

// --- Способы входа --------------------------------------------------------------

function PasswordForm({ user, changePassword, onDone, onCancel }) {
    const { t } = useTranslation();
    const [form, setForm] = useState({ current: "", next: "", repeat: "" });
    const [error, setError] = useState("");
    const set = (field) => (e) => { setForm((f) => ({ ...f, [field]: e.target.value })); setError(""); };

    const submit = async (event) => {
        event.preventDefault();
        if (form.next.length < PASSWORD_MIN_LENGTH) return setError(t("common.minChars", { count: PASSWORD_MIN_LENGTH }));
        if (form.next !== form.repeat) return setError(t("account.mismatch"));
        try {
            const hadPassword = user.hasPassword;
            await changePassword(form.current, form.next);
            onDone(hadPassword ? t("account.passwordChanged") : t("account.passwordSet"));
        } catch (e) {
            setError(errorText(e));
        }
    };

    return (
        <Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 1.25, maxWidth: 360, pt: 1, pb: 1.5, pl: { sm: 4.5 } }}>
            {user.hasPassword && (
                <PasswordField label={t("account.currentPassword")} value={form.current} onChange={set("current")} autoComplete="current-password" />
            )}
            <PasswordField
                label={t("account.newPassword")}
                value={form.next}
                onChange={set("next")}
                autoComplete="new-password"
                helperText={t("common.minChars", { count: PASSWORD_MIN_LENGTH })}
            />
            <PasswordField label={t("account.repeatPassword")} value={form.repeat} onChange={set("repeat")} autoComplete="new-password" />
            {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
            <Box sx={{ display: "flex", gap: 1 }}>
                <Button type="submit" variant="contained" disabled={!form.next} sx={{ textTransform: "none" }}>
                    {user.hasPassword ? t("account.changePassword") : t("account.setPassword")}
                </Button>
                <Button onClick={onCancel} sx={{ textTransform: "none" }}>{t("common.cancel")}</Button>
            </Box>
        </Box>
    );
}

function SignInPanel({ user, providers, changePassword }) {
    const { t } = useTranslation();
    const [editing, setEditing] = useState(false);
    const [notice, setNotice] = useState("");

    return (
        <Panel title={t("account.methods")}>
            <ListRow
                icon={<KeyIcon />}
                title={t("account.emailAndPassword")}
                badge={user.hasPassword ? <StatusBadge tone="success">{t("account.set")}</StatusBadge> : <StatusBadge>{t("account.notSet")}</StatusBadge>}
                subtitle={user.hasPassword
                    ? t("account.changeHint")
                    : t("account.addHint")}
                action={!editing && (
                    <Button size="small" variant="outlined" onClick={() => { setEditing(true); setNotice(""); }} sx={{ textTransform: "none" }}>
                        {user.hasPassword ? t("account.change") : t("account.setPassword")}
                    </Button>
                )}
            />
            <Collapse in={editing} unmountOnExit>
                <PasswordForm
                    user={user}
                    changePassword={changePassword}
                    onDone={(text) => { setEditing(false); setNotice(text); }}
                    onCancel={() => setEditing(false)}
                />
            </Collapse>
            {notice && <Alert severity="success" sx={{ py: 0, mb: 1 }} onClose={() => setNotice("")}>{notice}</Alert>}
            {(providers.google || user.googleLinked) && (
                <ListRow
                    icon={<GoogleIcon />}
                    title="Google"
                    badge={user.googleLinked ? <StatusBadge tone="success">{t("account.connected")}</StatusBadge> : <StatusBadge>{t("account.notConnected")}</StatusBadge>}
                    subtitle={user.googleLinked
                        ? t("account.googleHint")
                        : t("account.googleConnect", { email: user.email })}
                />
            )}
        </Panel>
    );
}

// --- Доступ --------------------------------------------------------------------

function AccessPanel({ user }) {
    const { t } = useTranslation();
    return (
        <Panel title={t("account.access")} description={t("account.grantedBy", { roles: user.roles.join(", ") || t("common.none") })}>
            {user.permissions.length === 0 ? (
                <ListRow
                    icon={<LockIcon />}
                    title={t("account.noAccess")}
                    subtitle={t("account.noAccessHint")}
                />
            ) : user.permissions.map((key) => (
                <ListRow
                    key={key}
                    icon={<CheckIcon sx={{ color: "success.main" }} />}
                    title={permissionTitle(key)}
                    subtitle={permissionHint(key)}
                />
            ))}
        </Panel>
    );
}

// --- Устройства ------------------------------------------------------------------

function DevicesPanel({ onChange }) {
    const { t } = useTranslation();
    const [sessions, setSessions] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            setSessions((await apiFetch("/auth/me/sessions")).sessions);
        } catch (e) {
            setError(errorText(e));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const run = async (action) => {
        setError("");
        try {
            await action();
            await load();
            onChange();
        } catch (e) {
            setError(errorText(e));
        }
    };

    const others = sessions?.filter((s) => !s.current).length ?? 0;

    return (
        <Panel
            title={t("account.devices")}
            description={t("account.devicesHint")}
            action={others > 0 && (
                <Button
                    size="small"
                    color="error"
                    onClick={() => run(() => apiFetch("/auth/me/sessions/revoke-others", { method: "POST" }))}
                    sx={{ textTransform: "none" }}
                >
                    {t("account.signOutOthers")}
                </Button>
            )}
        >
            {error && <Alert severity="error" sx={{ py: 0, mb: 1 }}>{error}</Alert>}
            {!sessions ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}><CircularProgress size={22} /></Box>
            ) : sessions.map((session) => {
                const device = describeUserAgent(session.userAgent);
                return (
                    <ListRow
                        key={session.id}
                        icon={device.mobile ? <PhoneIcon /> : <ComputerIcon />}
                        title={device.label}
                        badge={session.current && <StatusBadge tone="primary">{t("account.thisDevice")}</StatusBadge>}
                        subtitle={[
                            session.current ? t("account.activeNow") : t("account.active", { when: relativeTime(session.lastSeenAt) }),
                            session.ip,
                            t("account.signedIn", { date: formatDate(session.createdAt) })
                        ].filter(Boolean).join(" · ")}
                        action={!session.current && (
                            <Button
                                size="small"
                                onClick={() => run(() => apiFetch(`/auth/me/sessions/${session.id}`, { method: "DELETE" }))}
                                sx={{ textTransform: "none" }}
                            >
                                {t("common.signOut")}
                            </Button>
                        )}
                    />
                );
            })}
        </Panel>
    );
}

// --- Страница ----------------------------------------------------------------------

export default function MyAccount() {
    const { t } = useTranslation();
    const { user, loading, updateProfile, changePassword, logout, refresh } = useAuth();
    const providers = useProviders();
    const navigate = useNavigate();

    if (loading) return <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}><CircularProgress size={28} /></Box>;
    if (!user) return <Navigate to="/sign-in?returnTo=%2Fmy_account" replace />;

    return (
        <Box sx={{ maxWidth: 1040, mx: "auto", px: 2, py: { xs: 2, sm: 3 } }}>
            <PageHeader
                title={t("account.title")}
                subtitle={t("account.subtitle")}
                action={(
                    <Button
                        variant="outlined"
                        color="error"
                        startIcon={<LogoutIcon fontSize="small" />}
                        onClick={async () => { await logout(); navigate("/"); }}
                        sx={{ textTransform: "none" }}
                    >
                        {t("common.signOut")}
                    </Button>
                )}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "280px minmax(0, 1fr)" }, gap: 2, alignItems: "start" }}>
                <Summary user={user} />
                <Box sx={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                    <ProfilePanel key={user.id} user={user} updateProfile={updateProfile} />
                    <SignInPanel user={user} providers={providers} changePassword={changePassword} />
                    <AccessPanel user={user} />
                    <DevicesPanel key={user.sessionCount} onChange={refresh} />
                </Box>
            </Box>
        </Box>
    );
}
