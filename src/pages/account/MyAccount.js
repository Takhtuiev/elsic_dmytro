import React, { useCallback, useEffect, useState } from "react";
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
    describeUserAgent, displayName, formatDate, permissionHint, permissionTitle, relativeTime
} from "../../shared/auth/format";
import { ListRow, MetaRow, PageHeader, Panel, StatusBadge, UserAvatar } from "../../shared/ui/panels";
import PasswordField, { PASSWORD_MIN_LENGTH } from "../../shared/ui/PasswordField";

// --- Сводка слева --------------------------------------------------------------

function Summary({ user }) {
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
            <MetaRow label="Member since">{formatDate(user.createdAt)}</MetaRow>
            <MetaRow label="Last sign-in">{relativeTime(user.lastLoginAt)}</MetaRow>
            <MetaRow label="Active devices">{user.sessionCount ?? "—"}</MetaRow>
        </Panel>
    );
}

// --- Профиль -------------------------------------------------------------------

function ProfilePanel({ user, updateProfile }) {
    const [name, setName] = useState(user.name || "");
    const [status, setStatus] = useState(null);
    const changed = name.trim() !== (user.name || "");

    const save = async (event) => {
        event.preventDefault();
        try {
            await updateProfile({ name });
            setStatus({ type: "success", text: "Profile saved" });
        } catch (e) {
            setStatus({ type: "error", text: e.message });
        }
    };

    return (
        <Panel title="Profile">
            <Box component="form" onSubmit={save} sx={{ display: "grid", gridTemplateColumns: { sm: "1fr 1fr" }, gap: 1.5 }}>
                <TextField label="Name" size="small" value={name} onChange={(e) => { setName(e.target.value); setStatus(null); }} />
                <TextField
                    label="Email"
                    size="small"
                    value={user.email}
                    disabled
                    helperText={user.emailVerified ? "Verified" : "Not verified"}
                />
                <Box sx={{ gridColumn: { sm: "1 / -1" }, display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Button type="submit" variant="contained" disabled={!changed} sx={{ textTransform: "none" }}>Save</Button>
                    {status && <Typography sx={{ fontSize: "0.85rem", color: `${status.type}.main` }}>{status.text}</Typography>}
                </Box>
            </Box>
        </Panel>
    );
}

// --- Способы входа --------------------------------------------------------------

function PasswordForm({ user, changePassword, onDone, onCancel }) {
    const [form, setForm] = useState({ current: "", next: "", repeat: "" });
    const [error, setError] = useState("");
    const set = (field) => (e) => { setForm((f) => ({ ...f, [field]: e.target.value })); setError(""); };

    const submit = async (event) => {
        event.preventDefault();
        if (form.next.length < PASSWORD_MIN_LENGTH) return setError(`At least ${PASSWORD_MIN_LENGTH} characters`);
        if (form.next !== form.repeat) return setError("Passwords do not match");
        try {
            const hadPassword = user.hasPassword;
            await changePassword(form.current, form.next);
            onDone(hadPassword ? "Password changed. Other devices were signed out." : "Password set");
        } catch (e) {
            setError(e.message);
        }
    };

    return (
        <Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 1.25, maxWidth: 360, pt: 1, pb: 1.5, pl: { sm: 4.5 } }}>
            {user.hasPassword && (
                <PasswordField label="Current password" value={form.current} onChange={set("current")} autoComplete="current-password" />
            )}
            <PasswordField
                label="New password"
                value={form.next}
                onChange={set("next")}
                autoComplete="new-password"
                helperText={`At least ${PASSWORD_MIN_LENGTH} characters`}
            />
            <PasswordField label="Repeat new password" value={form.repeat} onChange={set("repeat")} autoComplete="new-password" />
            {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
            <Box sx={{ display: "flex", gap: 1 }}>
                <Button type="submit" variant="contained" disabled={!form.next} sx={{ textTransform: "none" }}>
                    {user.hasPassword ? "Change password" : "Set password"}
                </Button>
                <Button onClick={onCancel} sx={{ textTransform: "none" }}>Cancel</Button>
            </Box>
        </Box>
    );
}

function SignInPanel({ user, providers, changePassword }) {
    const [editing, setEditing] = useState(false);
    const [notice, setNotice] = useState("");

    return (
        <Panel title="Sign-in methods">
            <ListRow
                icon={<KeyIcon />}
                title="Email and password"
                badge={user.hasPassword ? <StatusBadge tone="success">Set</StatusBadge> : <StatusBadge>Not set</StatusBadge>}
                subtitle={user.hasPassword
                    ? "Changing the password signs you out on other devices."
                    : "Add a password to sign in with your email as well."}
                action={!editing && (
                    <Button size="small" variant="outlined" onClick={() => { setEditing(true); setNotice(""); }} sx={{ textTransform: "none" }}>
                        {user.hasPassword ? "Change" : "Set password"}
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
                    badge={user.googleLinked ? <StatusBadge tone="success">Connected</StatusBadge> : <StatusBadge>Not connected</StatusBadge>}
                    subtitle={user.googleLinked
                        ? "You can sign in with your Google account."
                        : `Sign in once with Google using ${user.email} to connect it.`}
                />
            )}
        </Panel>
    );
}

// --- Доступ --------------------------------------------------------------------

function AccessPanel({ user }) {
    return (
        <Panel title="Access" description={`Granted by your roles: ${user.roles.join(", ") || "none"}.`}>
            {user.permissions.length === 0 ? (
                <ListRow
                    icon={<LockIcon />}
                    title="No access to calculations yet"
                    subtitle="An administrator has to assign you a role."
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
    const [sessions, setSessions] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            setSessions((await apiFetch("/auth/me/sessions")).sessions);
        } catch (e) {
            setError(e.message);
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
            setError(e.message);
        }
    };

    const others = sessions?.filter((s) => !s.current).length ?? 0;

    return (
        <Panel
            title="Devices"
            description="Where you are signed in."
            action={others > 0 && (
                <Button
                    size="small"
                    color="error"
                    onClick={() => run(() => apiFetch("/auth/me/sessions/revoke-others", { method: "POST" }))}
                    sx={{ textTransform: "none" }}
                >
                    Sign out other devices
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
                        badge={session.current && <StatusBadge tone="primary">This device</StatusBadge>}
                        subtitle={[
                            session.current ? "Active now" : `Active ${relativeTime(session.lastSeenAt)}`,
                            session.ip,
                            `signed in ${formatDate(session.createdAt)}`
                        ].filter(Boolean).join(" · ")}
                        action={!session.current && (
                            <Button
                                size="small"
                                onClick={() => run(() => apiFetch(`/auth/me/sessions/${session.id}`, { method: "DELETE" }))}
                                sx={{ textTransform: "none" }}
                            >
                                Sign out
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
    const { user, loading, updateProfile, changePassword, logout, refresh } = useAuth();
    const providers = useProviders();
    const navigate = useNavigate();

    if (loading) return <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}><CircularProgress size={28} /></Box>;
    if (!user) return <Navigate to="/sign-in?returnTo=%2Fmy_account" replace />;

    return (
        <Box sx={{ maxWidth: 1040, mx: "auto", px: 2, py: { xs: 2, sm: 3 } }}>
            <PageHeader
                title="Account"
                subtitle="Your profile, sign-in methods and devices"
                action={(
                    <Button
                        variant="outlined"
                        color="error"
                        startIcon={<LogoutIcon fontSize="small" />}
                        onClick={async () => { await logout(); navigate("/"); }}
                        sx={{ textTransform: "none" }}
                    >
                        Sign out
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
