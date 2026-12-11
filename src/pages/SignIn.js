import React, { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
    Alert, Box, Button, Divider, IconButton, InputAdornment, Link, Paper, TextField, Typography
} from "@mui/material";
import GoogleIcon from "@mui/icons-material/Google";
import VisibilityIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffOutlined";
import { useAuth, useProviders } from "../shared/auth/AuthProvider";

const PASSWORD_MIN_LENGTH = 8;

const QUERY_ERRORS = {
    google: "Google sign-in failed. Please try again.",
    disabled: "This account is disabled. Contact an administrator."
};

// Только внутренний путь сайта
const safeReturnTo = (value) => (value && value.startsWith("/") && !value.startsWith("//") ? value : "/");

export default function SignIn() {
    const { isSignedIn, loading, login, register, loginWithGoogle } = useAuth();
    const providers = useProviders();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const returnTo = safeReturnTo(params.get("returnTo"));

    const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "login");
    const [form, setForm] = useState({ name: "", email: "", password: "" });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(QUERY_ERRORS[params.get("error")] || "");
    const [busy, setBusy] = useState(false);

    if (!loading && isSignedIn) return <Navigate to={returnTo} replace />;

    const isRegister = mode === "register";
    const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        if (isRegister && form.password.length < PASSWORD_MIN_LENGTH) {
            setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
            return;
        }
        setBusy(true);
        try {
            if (isRegister) await register(form);
            else await login(form.email, form.password);
            navigate(returnTo, { replace: true });
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Box sx={{ display: "flex", justifyContent: "center", px: 2, py: { xs: 4, sm: 8 } }}>
            <Paper variant="outlined" sx={{ width: "100%", maxWidth: 400, p: { xs: 2.5, sm: 3.5 }, borderRadius: 2 }}>
                <Typography component="h1" sx={{ fontSize: "1.4rem", fontWeight: 700, mb: 0.5 }}>
                    {isRegister ? "Create account" : "Sign in"}
                </Typography>
                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mb: 2.5 }}>
                    {isRegister ? "Access to engineering calculations is granted by an administrator." : "Welcome back."}
                </Typography>

                {providers.google && (
                    <>
                        <Button
                            fullWidth
                            variant="outlined"
                            startIcon={<GoogleIcon />}
                            onClick={() => loginWithGoogle(returnTo)}
                            sx={{ textTransform: "none", fontWeight: 600, py: 1, color: "text.primary", borderColor: "divider" }}
                        >
                            Continue with Google
                        </Button>
                        <Divider sx={{ my: 2.25, fontSize: "0.75rem", color: "text.secondary" }}>or</Divider>
                    </>
                )}

                <Box component="form" onSubmit={submit} noValidate sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                    {isRegister && (
                        <TextField label="Name" size="small" value={form.name} onChange={set("name")} autoComplete="name" />
                    )}
                    <TextField
                        label="Email"
                        type="email"
                        size="small"
                        required
                        value={form.email}
                        onChange={set("email")}
                        autoComplete="email"
                        autoFocus
                    />
                    <TextField
                        label="Password"
                        type={showPassword ? "text" : "password"}
                        size="small"
                        required
                        value={form.password}
                        onChange={set("password")}
                        autoComplete={isRegister ? "new-password" : "current-password"}
                        helperText={isRegister ? `At least ${PASSWORD_MIN_LENGTH} characters` : undefined}
                        slotProps={{
                            input: {
                                endAdornment: (
                                    <InputAdornment position="end">
                                        <IconButton
                                            size="small"
                                            aria-label={showPassword ? "Hide password" : "Show password"}
                                            onClick={() => setShowPassword((v) => !v)}
                                            edge="end"
                                        >
                                            {showPassword ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                                        </IconButton>
                                    </InputAdornment>
                                )
                            }
                        }}
                    />

                    {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}

                    <Button type="submit" variant="contained" disabled={busy} sx={{ textTransform: "none", fontWeight: 600, py: 1 }}>
                        {isRegister ? "Create account" : "Sign in"}
                    </Button>
                </Box>

                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mt: 2.5, textAlign: "center" }}>
                    {isRegister ? "Already have an account? " : "No account yet? "}
                    <Link component="button" type="button" onClick={() => { setMode(isRegister ? "login" : "register"); setError(""); }} sx={{ fontWeight: 600, verticalAlign: "baseline" }}>
                        {isRegister ? "Sign in" : "Create one"}
                    </Link>
                </Typography>
            </Paper>
        </Box>
    );
}
