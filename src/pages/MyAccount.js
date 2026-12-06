import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
    Alert, Avatar, Box, Button, Chip, CircularProgress, Paper, TextField, Typography
} from "@mui/material";
import LogoutIcon from "@mui/icons-material/LogoutOutlined";
import { useAuth } from "../shared/auth/AuthProvider";

const PASSWORD_MIN_LENGTH = 8;

const Section = ({ title, children }) => (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
        <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "text.secondary", mb: 1.5 }}>
            {title}
        </Typography>
        {children}
    </Paper>
);

function ProfileSection({ user, updateProfile }) {
    const [name, setName] = useState(user.name || "");
    const [status, setStatus] = useState(null);
    const changed = name.trim() !== (user.name || "");

    const save = async (event) => {
        event.preventDefault();
        try {
            await updateProfile({ name });
            setStatus({ type: "success", text: "Saved" });
        } catch (e) {
            setStatus({ type: "error", text: e.message });
        }
    };

    return (
        <Section title="Profile">
            <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
                <Avatar src={user.avatarUrl || undefined} sx={{ width: 52, height: 52, bgcolor: "primary.main", fontWeight: 700 }}>
                    {(user.name || user.email).charAt(0).toUpperCase()}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700 }} noWrap>{user.name || user.email}</Typography>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }} noWrap>{user.email}</Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.75 }}>
                        {user.roles.map((role) => <Chip key={role} label={role} size="small" variant="outlined" />)}
                        {user.googleLinked && <Chip label="Google" size="small" variant="outlined" />}
                    </Box>
                </Box>
            </Box>
            <Box component="form" onSubmit={save} sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                <TextField label="Name" size="small" value={name} onChange={(e) => { setName(e.target.value); setStatus(null); }} sx={{ flex: 1 }} />
                <Button type="submit" variant="contained" disabled={!changed} sx={{ textTransform: "none", height: 40 }}>Save</Button>
            </Box>
            {status && <Alert severity={status.type} sx={{ mt: 1.5, py: 0 }}>{status.text}</Alert>}
        </Section>
    );
}

function PasswordSection({ user, changePassword }) {
    const [form, setForm] = useState({ current: "", next: "", repeat: "" });
    const [status, setStatus] = useState(null);
    const set = (field) => (e) => { setForm((f) => ({ ...f, [field]: e.target.value })); setStatus(null); };

    const submit = async (event) => {
        event.preventDefault();
        if (form.next.length < PASSWORD_MIN_LENGTH) return setStatus({ type: "error", text: `At least ${PASSWORD_MIN_LENGTH} characters` });
        if (form.next !== form.repeat) return setStatus({ type: "error", text: "Passwords do not match" });
        try {
            await changePassword(form.current, form.next);
            setForm({ current: "", next: "", repeat: "" });
            setStatus({ type: "success", text: "Password updated. Other devices were signed out." });
        } catch (e) {
            setStatus({ type: "error", text: e.message });
        }
    };

    return (
        <Section title={user.hasPassword ? "Change password" : "Set a password"}>
            {!user.hasPassword && (
                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mb: 1.5 }}>
                    You sign in with Google. A password lets you sign in with email as well.
                </Typography>
            )}
            <Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 1.5, maxWidth: 360 }}>
                {user.hasPassword && (
                    <TextField label="Current password" type="password" size="small" value={form.current} onChange={set("current")} autoComplete="current-password" />
                )}
                <TextField label="New password" type="password" size="small" value={form.next} onChange={set("next")} autoComplete="new-password" />
                <TextField label="Repeat new password" type="password" size="small" value={form.repeat} onChange={set("repeat")} autoComplete="new-password" />
                <Box>
                    <Button type="submit" variant="contained" disabled={!form.next} sx={{ textTransform: "none" }}>
                        {user.hasPassword ? "Change password" : "Set password"}
                    </Button>
                </Box>
            </Box>
            {status && <Alert severity={status.type} sx={{ mt: 1.5, py: 0 }}>{status.text}</Alert>}
        </Section>
    );
}

export default function MyAccount() {
    const { user, loading, updateProfile, changePassword, logout } = useAuth();
    const navigate = useNavigate();

    if (loading) return <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}><CircularProgress size={28} /></Box>;
    if (!user) return <Navigate to="/sign-in?returnTo=%2Fmy_account" replace />;

    return (
        <Box sx={{ maxWidth: 640, mx: "auto", px: 2, py: { xs: 3, sm: 5 }, display: "flex", flexDirection: "column", gap: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <Typography component="h1" sx={{ fontSize: "1.4rem", fontWeight: 700 }}>My account</Typography>
                <Button
                    color="error"
                    startIcon={<LogoutIcon fontSize="small" />}
                    onClick={async () => { await logout(); navigate("/"); }}
                    sx={{ textTransform: "none" }}
                >
                    Sign out
                </Button>
            </Box>
            <ProfileSection key={user.id} user={user} updateProfile={updateProfile} />
            <PasswordSection user={user} changePassword={changePassword} />
        </Box>
    );
}
