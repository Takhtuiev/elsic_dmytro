// Подписи для страниц аккаунта и администрирования
import i18n from "../i18n";

// Названия прав: известные — на языке интерфейса, новые в базе — как пришли с сервера
const permissionText = (part) => (key, fallback) => i18n.t(`permissions.${key}.${part}`, { defaultValue: fallback || (part === "title" ? key : "") });
export const permissionTitle = permissionText("title");
export const permissionHint = permissionText("hint");

export const displayName = (user) => user?.name || user?.email || i18n.t("common.user");

export const initials = (user) => displayName(user)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

// «Chrome on Windows» из User-Agent; mobile — для значка устройства
export function describeUserAgent(ua = "") {
    const browser = /Edg\//.test(ua) ? "Edge"
        : /OPR\/|Opera/.test(ua) ? "Opera"
            : /Firefox\//.test(ua) ? "Firefox"
                : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
                    : /Safari\//.test(ua) ? "Safari"
                        : "";
    const os = /Windows/.test(ua) ? "Windows"
        : /Android/.test(ua) ? "Android"
            : /iPhone|iPad|iPod/.test(ua) ? "iOS"
                : /Mac OS X|Macintosh/.test(ua) ? "macOS"
                    : /Linux/.test(ua) ? "Linux"
                        : "";
    const label = browser && os ? i18n.t("account.deviceOn", { browser, os }) : browser || os || i18n.t("account.unknownDevice");
    return { label, mobile: /Mobi|Android|iPhone|iPad/.test(ua) };
}
