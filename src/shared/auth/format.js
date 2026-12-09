// Подписи и форматирование для страниц аккаунта и администрирования

// Понятные названия прав (ключи — как в базе)
export const PERMISSION_LABELS = {
    "calculation:use": { title: "Engineering calculations", hint: "Bending and heating calculations" },
    "users:manage": { title: "Manage users", hint: "Add users, assign roles, disable accounts" },
    "roles:manage": { title: "Manage roles", hint: "Create roles and edit their permissions" },
    "catalog:manage": { title: "Manage libraries", hint: "Add, edit and delete materials and machines" }
};

export const permissionTitle = (key, fallback) => PERMISSION_LABELS[key]?.title || fallback || key;
export const permissionHint = (key, fallback) => PERMISSION_LABELS[key]?.hint || fallback || "";

export const displayName = (user) => user?.name || user?.email || "User";

export const initials = (user) => displayName(user)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS = [
    ["year", 365 * 24 * 3600],
    ["month", 30 * 24 * 3600],
    ["week", 7 * 24 * 3600],
    ["day", 24 * 3600],
    ["hour", 3600],
    ["minute", 60]
];

// «5 minutes ago», «yesterday»; меньше минуты — «just now»
export function relativeTime(value) {
    if (!value) return "never";
    const seconds = (new Date(value).getTime() - Date.now()) / 1000;
    if (Math.abs(seconds) < 60) return "just now";
    const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s);
    return RELATIVE.format(Math.round(seconds / size), unit);
}

export const formatDate = (value) => (value
    ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "—");

export const formatDateTime = (value) => (value ? new Date(value).toLocaleString() : "—");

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
    const label = browser && os ? `${browser} on ${os}` : browser || os || "Unknown device";
    return { label, mobile: /Mobi|Android|iPhone|iPad/.test(ua) };
}
