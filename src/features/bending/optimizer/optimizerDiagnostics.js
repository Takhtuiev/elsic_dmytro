// Журнал для разбора работы оптимизатора сохраняет сервер разработки (setupProxy.js); на рабочем сайте
// принимать его некому
export const ENABLE_DIAGNOSTIC_LOGS = process.env.NODE_ENV === "development";

// previousLines — строки лога прошлых проходов (при продолжении оптимизации лог дописывается)
export function createDiagnosticLogger(previousLines = null) {
    if (!ENABLE_DIAGNOSTIC_LOGS) {
        return {
            log: () => {},
            getText: () => null,
            getLines: () => null
        };
    }

    const lines = Array.isArray(previousLines) ? [...previousLines] : [];

    return {
        log: payload => {
            lines.push(JSON.stringify(payload));
        },
        getText: () => (lines.length > 0 ? lines.join("\n") : null),
        getLines: () => [...lines]
    };
}

export async function downloadDiagnosticLog(logText) {
    if (!ENABLE_DIAGNOSTIC_LOGS || !logText) return;

    try {
        const response = await fetch("/__save-optimizer-log", {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: logText
        });

        if (!response.ok) {
            console.error(`Server rejected log save: ${response.status} ${response.statusText}`);
        }
    } catch (err) {
        console.error("Failed to save the diagnostic log to the project:", err);
    }
}
