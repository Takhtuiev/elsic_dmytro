import React, { useState } from "react";
import {
    Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField, Tooltip, Typography
} from "@mui/material";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import PasswordField, { PASSWORD_MIN_LENGTH } from "../../shared/ui/PasswordField";
import { generatePassword, RoleChecklist } from "./adminShared";

// Новый пользователь. Пароль необязателен: без него человек входит через Google с этим email
export default function AddUserDialog({ roles, onClose, onCreate }) {
    const defaultRoles = roles.filter((r) => r.isDefault).map((r) => r.key);
    const [form, setForm] = useState({ email: "", name: "", password: "", roles: defaultRoles });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = (field) => (value) => { setForm((f) => ({ ...f, [field]: value })); setError(""); };

    const submit = async (event) => {
        event.preventDefault();
        if (form.password && form.password.length < PASSWORD_MIN_LENGTH) {
            return setError(`Password: at least ${PASSWORD_MIN_LENGTH} characters`);
        }
        setBusy(true);
        try {
            await onCreate(form);
            onClose();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
            <Box component="form" onSubmit={submit} noValidate>
                <DialogTitle sx={{ fontSize: "1.1rem", fontWeight: 700 }}>Add user</DialogTitle>
                <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <Box sx={{ display: "grid", gridTemplateColumns: { sm: "1fr 1fr" }, gap: 1.5, pt: 0.75 }}>
                        <TextField
                            label="Email"
                            type="email"
                            size="small"
                            required
                            autoFocus
                            value={form.email}
                            onChange={(e) => set("email")(e.target.value)}
                        />
                        <TextField label="Name" size="small" value={form.name} onChange={(e) => set("name")(e.target.value)} />
                    </Box>
                    <Box>
                        <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                            <PasswordField
                                label="Password (optional)"
                                value={form.password}
                                onChange={(e) => set("password")(e.target.value)}
                                autoComplete="new-password"
                                helperText="Leave empty if the user will sign in with Google"
                                sx={{ flex: 1 }}
                            />
                            <Tooltip title="Generate">
                                <IconButton onClick={() => set("password")(generatePassword())} sx={{ mt: 0.25 }}>
                                    <AutorenewIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        </Box>
                    </Box>
                    <Box>
                        <Typography sx={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "text.secondary", mb: 1 }}>
                            Roles
                        </Typography>
                        <RoleChecklist roles={roles} value={form.roles} onChange={set("roles")} />
                    </Box>
                    {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={onClose} sx={{ textTransform: "none" }}>Cancel</Button>
                    <Button type="submit" variant="contained" disabled={busy || !form.email} sx={{ textTransform: "none" }}>Add user</Button>
                </DialogActions>
            </Box>
        </Dialog>
    );
}
