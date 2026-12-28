import React from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Typography } from "@mui/material";
import { Link } from "react-router-dom";

// Неизвестный адрес
export default function NotFound() {
    const { t } = useTranslation();
    return (
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 1, px: 2, py: { xs: 6, sm: 10 } }}>
            <Typography component="h1" sx={{ fontSize: "1.4rem", fontWeight: 700 }}>{t("notFound.title")}</Typography>
            <Typography sx={{ color: "text.secondary", mb: 1.5 }}>{t("notFound.text")}</Typography>
            <Button component={Link} to="/" variant="contained" disableElevation sx={{ textTransform: "none", fontWeight: 600 }}>
                {t("notFound.home")}
            </Button>
        </Box>
    );
}
