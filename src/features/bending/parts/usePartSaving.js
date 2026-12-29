// Сохранение детали в базу. Открытую деталь перезаписывает, если её можно менять (автор или право catalog:manage),
// иначе создаёт новую. Имя занято — предлагает заменить ту деталь или сохранить под другим именем
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button } from "@mui/material";
import { createCatalogItem, findPartByName, saveCatalogItem } from "../data/catalog";
import { errorText } from "../../../shared/i18n/errorText";
import { copyName, partContent } from "./partContent";

// parts — детали, уже встреченные в этой вкладке; onSaved(деталь) — сохранилась
export default function usePartSaving(parts, onSaved) {
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [nameTaken, setNameTaken] = useState(null); // { content, existing }

    const run = useCallback(async (content, action, ownId) => {
        setBusy(true);
        setError(null);
        setNameTaken(null);
        try {
            onSaved(await action());
        } catch (e) {
            // Какая деталь заняла имя — спросить сервер (в этой вкладке загружены не все детали)
            const existing = e.code === "name_taken" ? await findPartByName(content.name).catch(() => null) : null;
            if (existing && existing.id !== ownId) setNameTaken({ content, existing });
            else setError(errorText(e));
        } finally {
            setBusy(false);
        }
    }, [onSaved]);

    const save = useCallback((state) => {
        const content = partContent(state);
        const own = parts.find((p) => p.id === state.part?.id && p.canEdit);
        return run(content, () => (own
            ? saveCatalogItem("part", { ...content, id: own.id, version: state.part.version })
            : createCatalogItem("part", content)), own?.id);
    }, [parts, run]);

    const clear = useCallback(() => { setError(null); setNameTaken(null); }, []);

    const btnSx = { textTransform: "none", py: 0 };
    const notice = error ? (
        <Alert className="no-print" severity="error" onClose={clear} sx={{ py: 0, borderRadius: 0 }}>{error}</Alert>
    ) : nameTaken ? (
        <Alert className="no-print" severity="warning" onClose={clear} sx={{ py: 0, borderRadius: 0 }}>
            {t(nameTaken.existing.canEdit ? "part.exists" : "part.existsLocked", { name: nameTaken.existing.name })}
            <Box sx={{ display: "flex", gap: 1, mt: 0.5, flexWrap: "wrap" }}>
                {nameTaken.existing.canEdit && (
                    <Button
                        size="small" color="warning" variant="outlined" disabled={busy} sx={btnSx}
                        onClick={() => run(nameTaken.content, () => saveCatalogItem("part", {
                            ...nameTaken.content, name: nameTaken.existing.name, id: nameTaken.existing.id, version: nameTaken.existing.version
                        }))}
                    >
                        {t("part.replace")}
                    </Button>
                )}
                {[copyName(t, nameTaken.content.name, parts.map((p) => p.name))].map((name) => (
                    <Button
                        key={name} size="small" color="warning" variant="outlined" disabled={busy} sx={btnSx}
                        onClick={() => run({ ...nameTaken.content, name }, () => createCatalogItem("part", { ...nameTaken.content, name }))}
                    >
                        {t("part.saveAs", { name })}
                    </Button>
                ))}
            </Box>
        </Alert>
    ) : null;

    return { save, busy, notice, clear };
}
