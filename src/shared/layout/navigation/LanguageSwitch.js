import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, ListItemText, Menu, MenuItem, ToggleButton, ToggleButtonGroup } from "@mui/material";
import LanguageIcon from "@mui/icons-material/Language";
import { useAuth } from "../../auth/AuthProvider";
import { apiFetch } from "../../auth/api";
import { LANGUAGES, changeLanguage } from "../../i18n";

// Выбор языка: действует сразу и запоминается в браузере, у вошедшего пользователя — и в учётной записи
// (не сохранилось там — остаётся выбор в этом браузере)
function useLanguageChoice() {
    const { i18n, t } = useTranslation();
    const { user } = useAuth();
    const choose = (code) => {
        if (code === i18n.language) return;
        changeLanguage(code).catch(() => {});
        if (user) apiFetch("/auth/me/settings", { method: "PATCH", body: { language: code } }).catch(() => {});
    };
    return { language: i18n.language, choose, label: t("nav.language") };
}

// В шапке: код языка, по нажатию — список
export default function LanguageSwitch() {
    const { language, choose, label } = useLanguageChoice();
    const [anchor, setAnchor] = useState(null);
    const current = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];
    return (
        <>
            <Button
                onClick={(e) => setAnchor(e.currentTarget)}
                aria-label={`${label}: ${current.label}`}
                aria-haspopup="menu"
                startIcon={<LanguageIcon fontSize="small" />}
                sx={{ minWidth: 0, px: 1, borderRadius: 2, color: "text.secondary", fontWeight: 600, "& .MuiButton-startIcon": { mr: 0.5 } }}
            >
                {current.short}
            </Button>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
                {LANGUAGES.map((l) => (
                    <MenuItem key={l.code} lang={l.code} selected={l.code === language} onClick={() => { choose(l.code); setAnchor(null); }}>
                        <ListItemText primary={l.label} />
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
}

// В меню телефона: все языки сразу
export function LanguageToggle() {
    const { language, choose, label } = useLanguageChoice();
    return (
        <Box sx={{ px: 2, pt: 1 }}>
            <ToggleButtonGroup exclusive fullWidth size="small" color="primary" value={language} onChange={(_, code) => code && choose(code)} aria-label={label}>
                {LANGUAGES.map((l) => <ToggleButton key={l.code} value={l.code} aria-label={l.label} sx={{ minHeight: 40, fontWeight: 600 }}>{l.short}</ToggleButton>)}
            </ToggleButtonGroup>
        </Box>
    );
}
