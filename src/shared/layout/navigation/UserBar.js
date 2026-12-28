import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Avatar,
    Box,
    Button,
    Divider,
    IconButton,
    ListItemIcon,
    ListItemText,
    Menu,
    MenuItem,
    Typography,
    useTheme,
} from "@mui/material";

import {
    AccountCircleOutlined,
    AdminPanelSettingsOutlined,
    LoginOutlined,
    LogoutOutlined,
} from "@mui/icons-material";

import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";

function UserBar() {
    const { t } = useTranslation();
    const { user, loading, logout, hasPermission } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const theme = useTheme();
    const isDark = theme.palette.mode === "dark";

    const [anchorEl, setAnchorEl] = useState(null);
    const open = Boolean(anchorEl);

    if (loading) return null;

    // =========================================================
    // NOT AUTHENTICATED
    // =========================================================

    if (!user) {
        return (
            <Button
                variant="text"
                startIcon={<LoginOutlined fontSize="small" />}
                onClick={() =>
                    navigate(
                        `/sign-in?returnTo=${encodeURIComponent(location.pathname + location.search)}`
                    )
                }
                sx={{
                    height: 38,
                    px: 1.7,
                    borderRadius: 2,
                    textTransform: "none",
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    letterSpacing: 0.1,
                    color: "text.primary",
                    transition: "all .18s ease",

                    "& .MuiButton-startIcon": {
                        mr: 0.8,
                    },

                    "&:hover": {
                        bgcolor: "action.hover",
                    },

                    "&:focus-visible": {
                        outline: `2px solid ${theme.palette.primary.main}`,
                        outlineOffset: 2,
                    },
                }}
            >
                {t("nav.signIn")}
            </Button>
        );
    }

    // =========================================================
    // USER
    // =========================================================

    const name = user.name || user.email || t("common.user");
    const email = user.email || "";

    const handleOpen = (event) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const handleProfile = () => {
        handleClose();

        navigate("/my_account");
    };

    const handleAdmin = () => {
        handleClose();
        navigate("/administration");
    };

    const handleSignOut = async () => {
        handleClose();
        await logout();
        navigate("/");
    };

    return (
        <>
            <IconButton
                onClick={handleOpen}
                aria-label={t("nav.userMenu")}
                sx={{
                    width: 42,
                    height: 42,
                    p: 0.5,
                    borderRadius: "50%",
                    transition: "all .2s ease",

                    "&:hover": {
                        bgcolor: isDark
                            ? "rgba(255,255,255,.08)"
                            : "rgba(0,0,0,.05)",
                    },

                    "&:focus-visible": {
                        outline: `2px solid ${theme.palette.primary.main}`,
                        outlineOffset: 2,
                    },
                }}
            >
                <Avatar
                    src={user.avatarUrl || undefined}
                    alt={name}
                    sx={{
                        width: 34,
                        height: 34,
                        fontSize: 14,
                        fontWeight: 700,
                        bgcolor: "primary.main",
                    }}
                >
                    {name.charAt(0).toUpperCase()}
                </Avatar>
            </IconButton>

            <Menu
                anchorEl={anchorEl}
                open={open}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: "bottom",
                    horizontal: "right",
                }}
                transformOrigin={{
                    vertical: "top",
                    horizontal: "right",
                }}
                slotProps={{
                    paper: {
                        sx: {
                            mt: 1,
                            width: 280,
                            borderRadius: 2.5,
                            overflow: "hidden",
                            bgcolor: "background.paper",
                            border: "1px solid",
                            borderColor: "divider",
                            boxShadow: isDark
                                ? "0 16px 45px rgba(0,0,0,.45)"
                                : "0 12px 35px rgba(20,30,50,.12)",

                            "& .MuiMenuItem-root": {
                                borderRadius: 1.5,
                                mx: 0.75,
                                my: 0.25,
                                py: 1,
                            },
                        },
                    },
                }}
            >
                <Box sx={{ px: 2, py: 1.75 }}>
                    <Box
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                        }}
                    >
                        <Avatar
                            src={user.avatarUrl || undefined}
                            alt={name}
                            sx={{
                                width: 44,
                                height: 44,
                                fontWeight: 700,
                                bgcolor: "primary.main",
                            }}
                        >
                            {name.charAt(0).toUpperCase()}
                        </Avatar>

                        <Box sx={{ minWidth: 0 }}>
                            <Typography
                                fontWeight={700}
                                noWrap
                                sx={{ lineHeight: 1.3 }}
                            >
                                {name}
                            </Typography>

                            <Typography
                                variant="body2"
                                color="text.secondary"
                                noWrap
                                sx={{ mt: 0.25 }}
                            >
                                {email}
                            </Typography>
                        </Box>
                    </Box>
                </Box>

                <Divider />

                <Box sx={{ py: 0.75 }}>
                    <MenuItem onClick={handleProfile}>
                        <ListItemIcon>
                            <AccountCircleOutlined fontSize="small" />
                        </ListItemIcon>

                        <ListItemText
                            primary={t("nav.profile")}
                            secondary={t("nav.profileHint")}
                        />
                    </MenuItem>

                    {hasPermission("users:manage") && (
                        <MenuItem onClick={handleAdmin}>
                            <ListItemIcon>
                                <AdminPanelSettingsOutlined fontSize="small" />
                            </ListItemIcon>

                            <ListItemText
                                primary={t("nav.administration")}
                                secondary={t("nav.administrationHint")}
                            />
                        </MenuItem>
                    )}

                    <MenuItem
                        onClick={handleSignOut}
                        sx={{
                            color: "error.main",

                            "& .MuiListItemIcon-root": {
                                color: "error.main",
                            },
                        }}
                    >
                        <ListItemIcon>
                            <LogoutOutlined fontSize="small" />
                        </ListItemIcon>

                        <ListItemText primary={t("common.signOut")} />
                    </MenuItem>
                </Box>
            </Menu>
        </>
    );
}

export default UserBar;