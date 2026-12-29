// Действия открытой страницы в верхней панели: страница кладёт кнопки в <PageActions>, панель показывает их
// в <PageActionsSlot>. Уходит страница — уходят и кнопки
import React, { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { Box } from "@mui/material";

const PageActionsContext = createContext(null);

export function PageActionsProvider({ children }) {
    const slot = useState(null);
    return <PageActionsContext.Provider value={slot}>{children}</PageActionsContext.Provider>;
}

export function PageActionsSlot() {
    const [, setSlot] = useContext(PageActionsContext);
    return <Box ref={setSlot} sx={{ display: "flex", alignItems: "center", gap: 1, "&:empty": { display: "none" } }} />;
}

export function PageActions({ children }) {
    const [slot] = useContext(PageActionsContext);
    return slot && createPortal(children, slot);
}
