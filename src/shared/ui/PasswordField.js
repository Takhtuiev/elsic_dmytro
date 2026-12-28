import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, InputAdornment, TextField } from "@mui/material";
import VisibilityIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffOutlined";

export const PASSWORD_MIN_LENGTH = 8;

// Поле пароля с кнопкой «показать»
export default function PasswordField({ slotProps, ...props }) {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);
    return (
        <TextField
            size="small"
            type={visible ? "text" : "password"}
            {...props}
            slotProps={{
                ...slotProps,
                input: {
                    ...slotProps?.input,
                    endAdornment: (
                        <InputAdornment position="end">
                            <IconButton
                                size="small"
                                edge="end"
                                tabIndex={-1}
                                aria-label={visible ? t("common.hidePassword") : t("common.showPassword")}
                                onClick={() => setVisible((v) => !v)}
                            >
                                {visible ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                            </IconButton>
                        </InputAdornment>
                    )
                }
            }}
        />
    );
}
