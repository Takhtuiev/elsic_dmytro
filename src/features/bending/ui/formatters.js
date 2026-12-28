// Display formatting helpers.

export const formatTime = (seconds) => {
    if (!seconds || seconds < 0) return "0s";

    const totalSeconds = Math.floor(seconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    const larger = [hours > 0 && `${hours}h`, minutes > 0 && `${minutes}m`].filter(Boolean);
    // ноль впереди — только после минут: «1m 05s», но «5s»
    return [...larger, `${String(secs).padStart(larger.length ? 2 : 1, "0")}s`].join(" ");
};