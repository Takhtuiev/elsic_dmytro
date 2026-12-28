import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
    Alert, Box, Button, Divider, IconButton, InputAdornment, Link, Paper, TextField, Typography
} from "@mui/material";
import GoogleIcon from "@mui/icons-material/Google";
import VisibilityIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffOutlined";
import { useAuth, useProviders } from "../shared/auth/AuthProvider";
import { errorText } from "../shared/i18n/errorText";
import { PASSWORD_MIN_LENGTH } from "../shared/ui/PasswordField";

// Ошибка, с которой сервер вернул на эту страницу после входа через Google
const QUERY_ERRORS = { google: "signIn.google", disabled: "errors.account_disabled" };
// Здесь «не авторизован» — неверные данные входа, а не закончившаяся сессия. Сервер отдаёт на них свои коды
const SIGN_IN_ERRORS = { unauthorized: "errors.wrong_credentials", forbidden: "errors.account_disabled" };

// Только внутренний путь сайта
const safeReturnTo = (value) => (value && value.startsWith("/") && !value.startsWith("//") ? value : "/");

export default function SignIn() {
    const { t } = useTranslation();
    const { isSignedIn, loading, login, register, loginWithGoogle } = useAuth();
    const providers = useProviders();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const returnTo = safeReturnTo(params.get("returnTo"));

    const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "login");
    const [form, setForm] = useState({ name: "", email: "", password: "" });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(() => { const key = QUERY_ERRORS[params.get("error")]; return key ? t(key) : ""; });
    const [busy, setBusy] = useState(false);

    if (!loading && isSignedIn) return <Navigate to={returnTo} replace />;

    const isRegister = mode === "register";
    const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        if (isRegister && form.password.length < PASSWORD_MIN_LENGTH) {
            setError(t("errors.invalid_password", { min: PASSWORD_MIN_LENGTH }));
            return;
        }
        setBusy(true);
        try {
            if (isRegister) await register(form);
            else await login(form.email, form.password);
            navigate(returnTo, { replace: true });
        } catch (e) {
            setError(SIGN_IN_ERRORS[e.code] ? t(SIGN_IN_ERRORS[e.code]) : errorText(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Box sx={{ display: "flex", justifyContent: "center", px: 2, py: { xs: 4, sm: 8 } }}>
            <Paper variant="outlined" sx={{ width: "100%", maxWidth: 400, p: { xs: 2.5, sm: 3.5 }, borderRadius: 2 }}>
                <Typography component="h1" sx={{ fontSize: "1.4rem", fontWeight: 700, mb: 0.5 }}>
                    {isRegister ? t("signIn.register") : t("signIn.signIn")}
                </Typography>
                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mb: 2.5 }}>
                    {isRegister ? t("signIn.registerHint") : t("signIn.welcome")}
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
                            {t("signIn.withGoogle")}
                        </Button>
                        <Divider sx={{ my: 2.25, fontSize: "0.75rem", color: "text.secondary" }}>{t("signIn.or")}</Divider>
                    </>
                )}

                <Box component="form" onSubmit={submit} noValidate sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
                    {isRegister && (
                        <TextField label={t("common.name")} size="small" value={form.name} onChange={set("name")} autoComplete="name" />
                    )}
                    <TextField
                        label={t("common.email")}
                        type="email"
                        size="small"
                        required
                        value={form.email}
                        onChange={set("email")}
                        autoComplete="email"
                        autoFocus
                    />
                    <TextField
                        label={t("common.password")}
                        type={showPassword ? "text" : "password"}
                        size="small"
                        required
                        value={form.password}
                        onChange={set("password")}
                        autoComplete={isRegister ? "new-password" : "current-password"}
                        helperText={isRegister ? t("common.minChars", { count: PASSWORD_MIN_LENGTH }) : undefined}
                        slotProps={{
                            input: {
                                endAdornment: (
                                    <InputAdornment position="end">
                                        <IconButton
                                            size="small"
                                            aria-label={showPassword ? t("common.hidePassword") : t("common.showPassword")}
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
                        {isRegister ? t("signIn.register") : t("signIn.signIn")}
                    </Button>
                </Box>

                <Typography sx={{ fontSize: "0.85rem", color: "text.secondary", mt: 2.5, textAlign: "center" }}>
                    {isRegister ? t("signIn.haveAccount") : t("signIn.noAccount")}{" "}
                    <Link component="button" type="button" onClick={() => { setMode(isRegister ? "login" : "register"); setError(""); }} sx={{ fontWeight: 600, verticalAlign: "baseline" }}>
                        {isRegister ? t("signIn.signIn") : t("signIn.register")}
                    </Link>
                </Typography>
            </Paper>
        </Box>
    );
}
