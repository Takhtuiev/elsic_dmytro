// Элементы окон настроек (симуляция, станок, материал) в одном стиле с панелью результатов:
// секции с заголовком мелкими прописными и рамкой, строки «подпись — значение — единица»,
// числа моноширинным, единицы обычным серым текстом.
import React, { memo } from "react";
import { useTranslation } from "react-i18next";
import { Box, List, ListItemButton, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { NUMERIC_SX } from "../ui/uiKit";
import { formatNumber, unitText } from "../../../shared/i18n/format";

// Описания свойств (MATERIAL_SECTIONS, HEATER_GROUPS, BOX_GROUPS) хранят ключи словаря: здесь — подпись и пояснение
export const fieldText = (t, { label, hint }) => ({ label: t(label), hint: hint ? t(hint) : undefined });

// Секция: заголовок цветом акцента с линией под ним, справа — действие (переключатель, пояснение)
export const SettingsSection = memo(({ title, action, children }) => (
    <Box sx={{ minWidth: 0 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, pb: 0.4, mb: 0.5, borderBottom: "1px solid", borderColor: "text.disabled", minHeight: 26 }}>
            <Typography component="h3" sx={{ fontSize: "0.74rem", fontWeight: 700, color: "primary.main", whiteSpace: "nowrap", flex: 1 }}>
                {title}
            </Typography>
            {action}
        </Box>
        <Box sx={{ display: "flex", flexDirection: "column" }}>{children}</Box>
    </Box>
));
SettingsSection.displayName = "SettingsSection";

// Сетка строки: подпись | поле | единица (единица — фиксированной ширины, поля выровнены)
const ROW_SX = {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(5.5rem, 7.5rem) 4.5rem",
    alignItems: "center",
    columnGap: 1,
    minHeight: 30
};

// Подпись; пояснение — во всплывающей подсказке (подпись подчёркнута пунктиром).
// Длинная подпись переносится на вторую строку, а не обрезается многоточием
const Label = ({ children, hint, disabled }) => (
    <Typography
        title={hint}
        sx={{
            fontSize: "0.78rem",
            lineHeight: 1.25,
            color: disabled ? "text.disabled" : "text.primary",
            minWidth: 0,
            // перенос только между словами: «Heater temperature / factor», а не «temperat / ure»
            ...(hint && { textDecoration: "underline dotted", textDecorationColor: "rgba(127,127,127,0.6)", textUnderlineOffset: "3px", cursor: "help" })
        }}
    >
        {children}
    </Typography>
);

const Unit = ({ children }) => (
    <Typography sx={{ fontSize: "0.75rem", lineHeight: 1.25, color: "text.secondary", whiteSpace: "nowrap" }}>{unitText(children) || ""}</Typography>
);

// Компактное числовое поле: цифры моноширинным, по правому краю
// min / max — допустимый диапазон: вне его поле подсвечивается (значение всё равно принимается)
export const NumberInput = memo(({ value, onChange, disabled, min = 0, max, step, ariaLabel, placeholder }) => (
    <TextField
        error={typeof value === "number" && (value < min || (max != null && value > max))}
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value === "" ? "" : Number(e.target.value))}
        type="number"
        size="small"
        disabled={disabled}
        fullWidth
        placeholder={placeholder}
        slotProps={{
            htmlInput: {
                min,
                max,
                step,
                "aria-label": ariaLabel,
                style: { ...NUMERIC_SX, padding: "3px 8px", fontSize: "0.8rem", textAlign: "right" }
            }
        }}
    />
));
NumberInput.displayName = "NumberInput";

// Строка с числовым полем
export const NumberRow = memo(({ label, hint, value, onChange, unit, disabled, step, min, max }) => (
    <Box sx={ROW_SX}>
        <Label hint={hint} disabled={disabled}>{label}</Label>
        <NumberInput value={value} onChange={onChange} disabled={disabled} step={step} min={min} max={max} ariaLabel={label} />
        <Unit>{unit}</Unit>
    </Box>
));
NumberRow.displayName = "NumberRow";

// Строка с переключателем
export const ToggleRow = memo(({ label, hint, checked, onChange, disabled }) => (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 30 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
            <Label hint={hint} disabled={disabled}>{label}</Label>
        </Box>
        <Switch size="small" checked={Boolean(checked)} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} slotProps={{ input: { "aria-label": label } }} />
    </Box>
));
ToggleRow.displayName = "ToggleRow";

// Выбор одного варианта из нескольких — сегменты на всю ширину
export const SegmentedRow = memo(({ label, value, options, onChange }) => (
    <Box sx={{ py: 0.4 }}>
        {label && <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", mb: 0.5 }}>{label}</Typography>}
        <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={value}
            onChange={(_, v) => { if (v != null) onChange?.(v); }}
            sx={{
                "& .MuiToggleButton-root": {
                    textTransform: "none",
                    fontSize: "0.78rem",
                    py: 0.25,
                    px: 1,
                    lineHeight: 1.25,
                    flexDirection: "column"
                }
            }}
        >
            {options.map((o) => (
                <ToggleButton key={o.value} value={o.value} disabled={o.disabled}>
                    <span>{o.label}</span>
                    {o.hint && (
                        <Box component="span" sx={{ ...NUMERIC_SX, fontSize: "0.66rem", color: "text.secondary", lineHeight: 1.2 }}>{o.hint}</Box>
                    )}
                </ToggleButton>
            ))}
        </ToggleButtonGroup>
    </Box>
));
SegmentedRow.displayName = "SegmentedRow";

// Колонки: подпись тянется, значения — фиксированной ширины (подпись и число рядом, столбцы ровные)
// Подписи — не уже 8.5rem: длинная занимает не больше двух строк и не рвётся посреди слова;
// значения и единицы — узкие колонки по содержимому. На телефоне колонки уже: таблица с двумя
// нагревателями помещается по ширине экрана
const tableTemplate = (n) => ({
    xs: `minmax(5rem, 1fr) repeat(${n}, 4.5rem) 3.75rem`,
    sm: `minmax(8.5rem, 1fr) repeat(${n}, 5.25rem) 3.75rem`
});
// Ширина таблицы свойств: в окне её столько, сколько влезает в ряд (минимум — подписи и значения)
export const TABLES_GRID_SX = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 23rem), 1fr))",
    columnGap: 3,
    rowGap: 1.75,
    alignItems: "start"
};

// Шапка таблицы: название группы цветом акцента, подписи колонок значений справа и одна сплошная
// линия под всей шапкой
const TableHead = ({ title, columns }) => (
    <>
        <Typography sx={{ fontSize: "0.74rem", lineHeight: 1.25, fontWeight: 700, color: "primary.main", alignSelf: "end" }}>
            {title}
        </Typography>
        {columns.map((c) => (
            <Typography key={c.key} sx={{ fontSize: "0.68rem", lineHeight: 1.25, fontWeight: 600, color: "text.secondary", textAlign: "right", pr: c.inputPad ? 1 : 0, alignSelf: "end" }}>
                {c.label}
            </Typography>
        ))}
        <Box />
        <Box sx={{ gridColumn: "1 / -1", borderBottom: "1px solid", borderColor: "text.disabled", mt: 0.35, mb: 0.15 }} />
    </>
);

// Высота строки и правый отступ числа — как у поля ввода (NumberInput): таблица чтения и таблица правки
// совпадают по расположению, при переходе из справочника в правку ничего не сдвигается
const TABLE_GAPS = { columnGap: 0.75, rowGap: 0.4 };
const INPUT_HEIGHT = "calc(1.15rem + 6px)";
const INPUT_PAD_RIGHT = "9px";

// Таблица свойств «только чтение»: подпись | значение(я) | единица.
// inherited[колонка] — значение унаследовано (серым)
export const PropertyTable = memo(({ title, rows, columns }) => {
    const { t } = useTranslation();
    const cols = (columns || [{ key: "value", label: "" }]).map((c) => ({ ...c, inputPad: true }));
    return (
        <Box sx={{ display: "grid", gridTemplateColumns: tableTemplate(cols.length), ...TABLE_GAPS, alignItems: "center", minWidth: 0 }}>
            {title && <TableHead title={title} columns={cols} />}
            {rows.map((r) => (
                <React.Fragment key={r.key}>
                    <Label hint={r.hint}>{r.label}</Label>
                    {cols.map((c) => {
                        const v = columns ? r.values?.[c.key] : r.value;
                        const inherited = columns && r.inherited?.[c.key];
                        return (
                            <Typography
                                key={c.key}
                                noWrap
                                title={inherited ? t("library.sameAsTopHeater") : undefined}
                                sx={{ ...NUMERIC_SX, fontSize: "0.8rem", lineHeight: INPUT_HEIGHT, pr: INPUT_PAD_RIGHT, fontWeight: inherited ? 400 : 600, color: inherited ? "text.disabled" : "text.primary", textAlign: "right" }}
                            >
                                {v === undefined || v === null || v === "" ? "—" : formatNumber(v)}
                            </Typography>
                        );
                    })}
                    <Unit>{r.unit}</Unit>
                </React.Fragment>
            ))}
        </Box>
    );
});
PropertyTable.displayName = "PropertyTable";

// Таблица свойств с полями ввода (одна или несколько колонок значений)
export const PropertyEditTable = memo(({ title, rows, columns, onChange }) => {
    const cols = (columns || [{ key: "value", label: "" }]).map((c) => ({ ...c, inputPad: true }));
    return (
        <Box sx={{ display: "grid", gridTemplateColumns: tableTemplate(cols.length), ...TABLE_GAPS, alignItems: "center", minWidth: 0 }}>
            {title && <TableHead title={title} columns={cols} />}
            {rows.map((r) => (
                <React.Fragment key={r.key}>
                    <Label hint={r.hint}>{r.label}</Label>
                    {cols.map((c) => (
                        <NumberInput
                            key={c.key}
                            value={columns ? r.values?.[c.key] : r.value}
                            placeholder={r.placeholders?.[c.key] != null ? formatNumber(r.placeholders[c.key]) : undefined}
                            onChange={(v) => onChange?.(r.key, c.key, v)}
                            step={r.step}
                            min={r.min}
                            max={r.max}
                            ariaLabel={`${r.label} ${c.label}`}
                        />
                    ))}
                    <Unit>{r.unit}</Unit>
                </React.Fragment>
            ))}
        </Box>
    );
});
PropertyEditTable.displayName = "PropertyEditTable";

// Окно со списком слева и свойствами выбранного справа (детали: их много, со схемами и поиском)
// getIcon — необязательный значок перед названием (например, схема детали); footer — под списком (например, «Show more»)
export const LibraryLayout = ({ title, items, isSelected, onSelect, getKey, getLabel, getIcon, footer, children, empty }) => (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: { md: 360 } }}>
        <Box
            sx={{
                flex: { md: "0 0 200px" },
                borderRight: { md: "1px solid" },
                borderBottom: { xs: "1px solid", md: "none" },
                borderColor: "divider",
                p: 1.25,
                maxHeight: { md: 520 },
                overflowY: "auto"
            }}
        >
            <Typography sx={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "text.secondary", px: 0.75, mb: 0.75 }}>
                {title}
                <Box component="span" sx={{ fontWeight: 400, ml: 0.75 }}>{items.length}</Box>
            </Typography>
            <List disablePadding dense>
                {items.map((item) => {
                    const selected = isSelected(item);
                    return (
                        <ListItemButton
                            key={getKey(item)}
                            id={`library-item-${getKey(item)}`}
                            selected={selected}
                            onClick={() => onSelect(item)}
                            sx={{
                                borderRadius: 0,
                                py: 0.5,
                                px: 1,
                                borderLeft: "2px solid",
                                borderLeftColor: selected ? "primary.main" : "divider",
                                "&.Mui-selected, &.Mui-selected:hover": { bgcolor: "transparent" },
                                "&:hover": { bgcolor: "transparent", borderLeftColor: selected ? "primary.main" : "text.secondary" }
                            }}
                        >
                            {getIcon && <Box sx={{ mr: 1, display: "flex", alignItems: "center" }}>{getIcon(item)}</Box>}
                            <Typography sx={{ fontSize: "0.82rem", lineHeight: 1.3, fontWeight: selected ? 600 : 400, color: selected ? "primary.main" : "text.primary", overflowWrap: "anywhere" }}>{getLabel(item)}</Typography>
                        </ListItemButton>
                    );
                })}
            </List>
            {footer}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, py: 2, px: { xs: 0, sm: 2 } }}>
            {children || (
                <Box sx={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", py: 4 }}>
                    <Typography sx={{ fontSize: "0.82rem", color: "text.secondary" }}>{empty}</Typography>
                </Box>
            )}
        </Box>
    </Box>
);

// Стрелки вверх/вниз — выбор соседнего элемента справочника (если не открыт другой диалог)
export const useListKeyboardNav = (items, selectedIndex, onSelect, getKey, blocked) => {
    React.useEffect(() => {
        const onKey = (event) => {
            // стрелку уже обработало раскрытое или выбранное поле выбора
            if (event.defaultPrevented || blocked || !items.length) return;
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            const tag = event.target?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA") return;
            event.preventDefault();
            const next = event.key === "ArrowDown"
                ? (selectedIndex < items.length - 1 ? selectedIndex + 1 : 0)
                : (selectedIndex > 0 ? selectedIndex - 1 : items.length - 1);
            const item = items[next];
            if (!item) return;
            onSelect(item);
            document.getElementById(`library-item-${getKey(item)}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [items, selectedIndex, onSelect, getKey, blocked]);
};
