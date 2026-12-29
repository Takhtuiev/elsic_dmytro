// Сообщение о проблеме: ошибка или предупреждение
import React from "react";
import { Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";

export default function Notice({ type, children }) {
    const tone = type === "error" ? "error" : "warning";
    const Icon = type === "error" ? ErrorOutlineIcon : WarningAmberIcon;
    return (
        <Box
            role="status"
            sx={(theme) => ({
                mx: 1.5,
                mt: 1,
                px: 1.25,
                py: 0.75,
                display: "flex",
                alignItems: "center",
                gap: 1,
                borderRadius: 1,
                border: "1px solid",
                borderColor: alpha(theme.palette[tone].main, 0.5),
                bgcolor: alpha(theme.palette[tone].main, 0.07),
                color: `${tone}.main`,
                fontSize: "0.8rem",
                fontWeight: 500
            })}
        >
            <Icon fontSize="small" />
            <Box sx={{ color: "text.primary" }}>{children}</Box>
        </Box>
    );
}
