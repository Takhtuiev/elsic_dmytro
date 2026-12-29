// Правка одного значения на месте: маленькое окно у самого значения
import React, { useLayoutEffect, useRef, useState } from "react";
import { Box, InputAdornment, MenuItem, MenuList, Popover, TextField, Typography } from "@mui/material";
import { NUMERIC_SX } from "./uiKit";
import { formatNumber, unitText } from "../../../shared/i18n/format";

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

// Одно число: курсор сразу в поле; hint — пояснение под ним
export const ValuePopover = ({ label, unit, hint, ...popover }) => (
    <DraftPopover {...popover}>
        {(draft, setDraft, apply) => (
            <Box sx={{ px: 2, pt: 2, pb: 1.5 }}>
                <ValueField label={label} unit={unit} value={draft} onChange={setDraft} onEnter={apply} isFocused />
                {hint && <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.4, mt: 1 }}>{hint}</Typography>}
            </Box>
        )}
    </DraftPopover>
);

// Частые значения списком, под ними — своё; formatPreset — вид значения в списке
export const PresetPopover = ({ presets, formatPreset, label, unit, ...popover }) => (
    <DraftPopover {...popover}>
        {(draft, setDraft, apply) => (
            <>
                <MenuList dense sx={{ pb: 0.5 }}>
                    {presets.map((preset) => (
                        <MenuItem key={preset} selected={Number(popover.initial) === preset} onClick={() => { popover.onApply(preset); popover.onClose(); }} sx={NUMERIC_SX}>
                            {formatPreset ? formatPreset(preset) : `${formatNumber(preset)} ${unitText(unit)}`}
                        </MenuItem>
                    ))}
                </MenuList>
                <Box sx={{ px: 2, pt: 1, pb: 1.5 }}>
                    <ValueField label={label} unit={unit} value={draft} onChange={setDraft} onEnter={apply} />
                </Box>
            </>
        )}
    </DraftPopover>
);
