// Правка одного значения на месте: маленькое окно у самого значения
import React, { useLayoutEffect, useRef, useState } from "react";
import { InputAdornment, Popover, TextField } from "@mui/material";
import { NUMERIC_SX } from "./uiKit";
import { unitText } from "../../../shared/i18n/format";

// Число в маленьком окне; 1rem — мельче iPhone при вводе увеличивает страницу. isFocused — курсор сразу в поле:
// клавиатура на телефоне появляется, только если он встал в этом же нажатии, поэтому useLayoutEffect
export const ValueField = ({ label, unit, value, onChange, onEnter, isFocused }) => {
    const inputRef = useRef(null);
    useLayoutEffect(() => { if (isFocused) inputRef.current.focus({ preventScroll: true }); }, [isFocused]);
    return (
        <TextField
            label={label}
            type="number"
            size="small"
            fullWidth
            inputRef={inputRef}
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault(); // окно закроется, курсор вернётся на кнопку — и это же нажатие открыло бы его снова
                onEnter();
            }}
            slotProps={{
                htmlInput: { min: 0, step: "any", inputMode: "decimal", style: { ...NUMERIC_SX, fontSize: "1rem", textAlign: "right" } },
                input: { endAdornment: <InputAdornment position="end">{unitText(unit)}</InputAdornment> }
            }}
        />
    );
};

// Окно со значением: правка — в черновике, применяется при закрытии (нажатие рядом, Enter); Esc — не менять
export const DraftPopover = ({ anchor, initial, isValid, onApply, onClose, children }) => {
    const [draft, setDraft] = useState(initial);
    const apply = () => {
        if (isValid(draft)) onApply(draft);
        onClose();
    };
    return (
        <Popover
            open
            anchorEl={anchor}
            onClose={(_, reason) => (reason === "escapeKeyDown" ? onClose() : apply())}
            anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
            slotProps={{ paper: { sx: { width: 260, maxWidth: "calc(100vw - 32px)" } } }}
        >
            {children(draft, setDraft, apply)}
        </Popover>
    );
};
