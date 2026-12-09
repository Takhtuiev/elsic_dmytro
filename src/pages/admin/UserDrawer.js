import React, { useEffect, useState } from "react";
import {
    Alert, Box, Button, Divider, Drawer, IconButton, Switch, Tooltip, Typography
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import { displayName, formatDate, relativeTime } from "../../shared/auth/format";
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
    const [password, setPassword] = useState("");
    const [result, setResult] = useState(null);

    const save = async () => {
        if (password.length < PASSWORD_MIN_LENGTH) return setResult({ type: "error", text: `At least ${PASSWORD_MIN_LENGTH} characters` });
        const ok = await actions.setPassword(user, password);
        if (ok) {
            setResult({ type: "success", text: "Password set. Give it to the user; their sessions were ended." });
            setPassword("");
        }
    };

    return (
        <Section title="Password">
            <Typography sx={{ fontSize: "0.8rem", color: "text.secondary", mb: 1.25 }}>
                {user.hasPassword ? "The user has a password." : "The user has no password (signs in with Google)."}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                <PasswordField
                    label="New password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setResult(null); }}
                    autoComplete="new-password"
                    sx={{ flex: 1 }}
                />
                <Tooltip title="Generate">
                    <IconButton onClick={() => { setPassword(generatePassword()); setResult(null); }} sx={{ mt: 0.25 }}>
                        <AutorenewIcon fontSize="small" />
                    </IconButton>
                </Tooltip>
                <Button variant="outlined" onClick={save} disabled={!password} sx={{ textTransform: "none", height: 40 }}>Set</Button>
            </Box>
            {result && <Alert severity={result.type} sx={{ mt: 1, py: 0 }}>{result.text}</Alert>}
        </Section>
    );
}

export default function UserDrawer({ user, roles, isMe, actions, onClose }) {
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
                        {user.email}{isMe ? " · you" : ""}
                    </Typography>
                </Box>
                <IconButton onClick={onClose} aria-label="Close"><CloseIcon /></IconButton>
            </Box>
            <Divider />

            <Box sx={{ overflowY: "auto", flex: 1 }}>
                <Section
                    title="Roles"
                    action={rolesChanged && (
                        <Box sx={{ display: "flex", gap: 0.5 }}>
                            <Button size="small" onClick={() => setSelectedRoles(user.roles)} sx={{ textTransform: "none" }}>Reset</Button>
                            <Button size="small" variant="contained" onClick={() => actions.update(user, { roles: selectedRoles })} sx={{ textTransform: "none" }}>
                                Save
                            </Button>
                        </Box>
                    )}
                >
                    <RoleChecklist roles={roles} value={selectedRoles} onChange={setSelectedRoles} />
                </Section>

                <Section title="Account">
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                        <Box>
                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>Account enabled</Typography>
                            <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>
                                {isMe ? "You cannot disable your own account." : "A disabled user is signed out and cannot sign in."}
                            </Typography>
                        </Box>
                        <Switch
                            checked={user.isActive}
                            disabled={isMe}
                            onChange={(e) => actions.update(user, { isActive: e.target.checked })}
                            slotProps={{ input: { "aria-label": "Account enabled" } }}
                        />
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, mt: 1.5 }}>
                        <Box>
                            <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>Signed in on {user.sessionCount} device{user.sessionCount === 1 ? "" : "s"}</Typography>
                            <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>
                                {isMe ? "Your other devices will be signed out." : "The user will have to sign in again."}
                            </Typography>
                        </Box>
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={user.sessionCount === 0 || (isMe && user.sessionCount <= 1)}
                            onClick={() => actions.revokeSessions(user)}
                            sx={{ textTransform: "none", whiteSpace: "nowrap" }}
                        >
                            Sign out everywhere
                        </Button>
                    </Box>
                </Section>

                <PasswordSection key={user.id} user={user} actions={actions} />

                <Section title="Details">
                    <MetaRow label="Member since">{formatDate(user.createdAt)}</MetaRow>
                    <MetaRow label="Last sign-in">{relativeTime(user.lastLoginAt)}</MetaRow>
                    <MetaRow label="Email">{user.emailVerified ? "Verified" : "Not verified"}</MetaRow>
                    <MetaRow label="Sign-in">
                        {[user.hasPassword && "Password", user.googleLinked && "Google"].filter(Boolean).join(", ") || "None"}
                    </MetaRow>
                    <MetaRow label="Permissions">{user.permissions.length}</MetaRow>
                </Section>

                {!isMe && (
                    <Section title="Danger zone">
                        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                            <Typography sx={{ fontSize: "0.8rem", color: "text.secondary" }}>
                                Deleting removes the account and its sessions. This cannot be undone.
                            </Typography>
                            <Button color="error" variant="outlined" size="small" onClick={() => setConfirm("delete")} sx={{ textTransform: "none", whiteSpace: "nowrap" }}>
                                Delete user
                            </Button>
                        </Box>
                    </Section>
                )}
            </Box>

            <ConfirmDialog
                open={confirm === "delete"}
                title="Delete user?"
                text={`${user.email} will be deleted permanently.`}
                confirmLabel="Delete"
                onClose={() => setConfirm(null)}
                onConfirm={async () => {
                    setConfirm(null);
                    if (await actions.remove(user)) onClose();
                }}
            />
        </Drawer>
    );
}
