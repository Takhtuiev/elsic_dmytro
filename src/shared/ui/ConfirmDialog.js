// Подтверждение необратимого действия (удаление): что именно, к чему приведёт, отдельная красная кнопка.
// Фокус — на «Cancel», чтобы случайный Enter ничего не удалил. Ошибка показывается здесь же, окно не закрывается
import React from "react";
import { useTranslation } from "react-i18next";
import {
    Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography
} from "@mui/material";
import WarningAmberIcon from "@mui/icons-material/WarningAmberRounded";

export default function ConfirmDialog({
    open,
    title,
    children,
    confirmLabel,
    busy = false,
    error,
    onConfirm,
    onClose
}) {
    const { t } = useTranslation();
    const close = () => { if (!busy) onClose?.(); };
    return (
        <Dialog open={open} onClose={close} maxWidth="xs" fullWidth aria-labelledby="confirm-dialog-title">
            <DialogTitle id="confirm-dialog-title" sx={{ display: "flex", alignItems: "center", gap: 1, pb: 1, fontSize: "1rem", fontWeight: 700 }}>
                <WarningAmberIcon color="error" fontSize="small" />
                <Box component="span" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{title}</Box>
            </DialogTitle>
            <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {children && <Typography component="div" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>{children}</Typography>}
                <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>{t("common.cannotBeUndone")}</Typography>
                {error && <Alert severity="error" sx={{ py: 0 }}>{error}</Alert>}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2 }}>
                <Button onClick={close} disabled={busy} autoFocus sx={{ textTransform: "none", color: "text.secondary" }}>
                    {t("common.cancel")}
                </Button>
                <Button
                    onClick={onConfirm}
                    disabled={busy}
                    variant="contained"
                    color="error"
                    disableElevation
                    startIcon={busy ? <CircularProgress size={14} color="inherit" /> : undefined}
                    sx={{ textTransform: "none", fontWeight: 600 }}
                >
                    {confirmLabel ?? t("common.delete")}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
