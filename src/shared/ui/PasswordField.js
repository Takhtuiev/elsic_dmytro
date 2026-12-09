import React, { useState } from "react";
import { IconButton, InputAdornment, TextField } from "@mui/material";
import VisibilityIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffOutlined";

export const PASSWORD_MIN_LENGTH = 8;

// Поле пароля с кнопкой «показать»
export default function PasswordField({ slotProps, ...props }) {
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
                                aria-label={visible ? "Hide password" : "Show password"}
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
