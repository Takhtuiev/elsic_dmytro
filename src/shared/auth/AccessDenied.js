import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, Chip, Paper, Tooltip, Typography } from "@mui/material";
import { alpha, keyframes } from "@mui/material/styles";
import LockIcon from "@mui/icons-material/LockOutlined";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ContentCopyIcon from "@mui/icons-material/ContentCopyOutlined";
import { useAuth } from "./AuthProvider";

// Названия прав для этой страницы (в администрировании они на английском)
const NEEDED = {
    "calculation:use": "Berechnungen",
    "users:manage": "Benutzerverwaltung"
};

const pulse = keyframes`
    0% { transform: scale(1); opacity: 0.6; }
    70% { transform: scale(2.6); opacity: 0; }
    100% { transform: scale(2.6); opacity: 0; }
`;

// Индикатор «ждём»: точка с расходящимся кругом
const LiveDot = () => (
    <Box component="span" sx={{ position: "relative", display: "inline-flex", width: 8, height: 8, flexShrink: 0 }}>
        <Box component="span" sx={{ position: "absolute", inset: 0, borderRadius: "50%", bgcolor: "primary.main", animation: `${pulse} 1.8s ease-out infinite` }} />
        <Box component="span" sx={{ position: "relative", width: 8, height: 8, borderRadius: "50%", bgcolor: "primary.main" }} />
    </Box>
);

const InfoRow = ({ label, children }) => (
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, py: 1, borderTop: "1px solid", borderColor: "divider", "&:first-of-type": { borderTop: 0 } }}>
        <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", flexShrink: 0 }}>{label}</Typography>
        <Box sx={{ minWidth: 0, display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 0.5 }}>{children}</Box>
    </Box>
);

// Нет прав на страницу. Protect передаёт permission/role; пока страница открыта,
// права перепроверяются, и выданный доступ откроет её без перезагрузки
export default function AccessDenied({ permission, role }) {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [copied, setCopied] = useState(false);

    const needed = permission ? NEEDED[permission] ?? permission : role ? `Rolle „${role}“` : "Zugriff auf diese Seite";

    const copyEmail = async () => {
        try {
            await navigator.clipboard.writeText(user.email);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    };

    return (
        <Box sx={{ display: "flex", justifyContent: "center", px: 2, py: { xs: 4, sm: 8 } }}>
            <Paper variant="outlined" sx={{ width: "100%", maxWidth: 460, borderRadius: 3, overflow: "hidden" }}>
                <Box sx={{ px: { xs: 2.5, sm: 3.5 }, pt: { xs: 3, sm: 4 }, pb: 2.5, textAlign: "center" }}>
                    <Box
                        sx={(theme) => ({
                            width: 56,
                            height: 56,
                            mx: "auto",
                            mb: 2,
                            borderRadius: "50%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: theme.palette.warning.main,
                            bgcolor: alpha(theme.palette.warning.main, theme.palette.mode === "dark" ? 0.16 : 0.1),
                            boxShadow: `0 0 0 8px ${alpha(theme.palette.warning.main, theme.palette.mode === "dark" ? 0.06 : 0.05)}`
                        })}
                    >
                        <LockIcon />
                    </Box>
                    <Typography component="h1" sx={{ fontSize: "1.35rem", fontWeight: 700, letterSpacing: "-0.01em", mb: 0.75 }}>
                        {user ? "Noch kein Zugriff" : "Zugriff verweigert"}
                    </Typography>
                    <Typography sx={{ fontSize: "0.9rem", color: "text.secondary", lineHeight: 1.55, maxWidth: 360, mx: "auto" }}>
                        Für diese Seite benötigen Sie die Berechtigung <Box component="strong" sx={{ color: "text.primary", fontWeight: 600 }}>{needed}</Box>.
                        {" "}Bitten Sie einen Administrator, Ihnen eine passende Rolle zuzuweisen.
                    </Typography>
                </Box>

                {user && (
                    <Box sx={{ px: { xs: 2.5, sm: 3.5 }, pb: 2.5 }}>
                        <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, px: 1.75, py: 0.5 }}>
                            <InfoRow label="Angemeldet als">
                                <Typography noWrap sx={{ fontSize: "0.85rem", fontWeight: 500 }}>{user.email}</Typography>
                                <Tooltip title={copied ? "Kopiert" : "E-Mail-Adresse für den Administrator kopieren"}>
                                    <Box
                                        component="button"
                                        type="button"
                                        onClick={copyEmail}
                                        aria-label="E-Mail-Adresse kopieren"
                                        sx={{
                                            display: "inline-flex", p: 0.25, border: 0, bgcolor: "transparent", cursor: "pointer",
                                            color: copied ? "success.main" : "text.secondary", "&:hover": { color: "primary.main" }
                                        }}
                                    >
                                        <ContentCopyIcon sx={{ fontSize: 16 }} />
                                    </Box>
                                </Tooltip>
                            </InfoRow>
                            <InfoRow label="Ihre Rollen">
                                {user.roles.length
                                    ? user.roles.map((r) => <Chip key={r} label={r} size="small" variant="outlined" sx={{ height: 22 }} />)
                                    : <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>keine</Typography>}
                            </InfoRow>
                        </Box>
                    </Box>
                )}

                {user && (
                    <Box
                        role="status"
                        sx={(theme) => ({
                            display: "flex",
                            alignItems: "center",
                            gap: 1.25,
                            px: { xs: 2.5, sm: 3.5 },
                            py: 1.25,
                            bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.1 : 0.05),
                            borderTop: "1px solid",
                            borderBottom: "1px solid",
                            borderColor: "divider"
                        })}
                    >
                        <LiveDot />
                        <Typography sx={{ fontSize: "0.82rem", color: "text.secondary" }}>
                            Warten auf Freigabe – die Seite öffnet sich automatisch.
                        </Typography>
                    </Box>
                )}

                <Box sx={{ display: "flex", gap: 1, justifyContent: "center", flexWrap: "wrap", px: { xs: 2.5, sm: 3.5 }, py: 2 }}>
                    <Button
                        startIcon={<ArrowBackIcon />}
                        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
                        sx={{ textTransform: "none" }}
                    >
                        Zurück
                    </Button>
                    {user && (
                        <Button variant="outlined" onClick={() => navigate("/my_account")} sx={{ textTransform: "none" }}>
                            Mein Konto
                        </Button>
                    )}
                </Box>
            </Paper>
        </Box>
    );
}
