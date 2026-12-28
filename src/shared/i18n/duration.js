// Длительность текстом; без зависимостей: этим пользуется и модель нагрева в своём потоке

// units — обозначения часов, минут и секунд на языке интерфейса (shared/i18n/format.js)
export const formatTime = (seconds, units = { h: "h", m: "m", s: "s" }) => {
    if (!seconds || seconds < 0) return `0${units.s}`;

    const totalSeconds = Math.floor(seconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    const larger = [hours > 0 && `${hours}${units.h}`, minutes > 0 && `${minutes}${units.m}`].filter(Boolean);
    // ноль впереди — только после минут: «1m 05s», но «5s»
    return [...larger, `${String(secs).padStart(larger.length ? 2 : 1, "0")}${units.s}`].join(" ");
};
