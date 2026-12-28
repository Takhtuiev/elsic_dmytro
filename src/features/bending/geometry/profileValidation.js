// Что не так с профилем — текстом на языке интерфейса (t — перевод); null — всё в порядке
export const validateProfile = (t, profile) => {
    if (!profile) return t("validation.missing");

    const thickness = Number(profile.thickness);
    if (!Number.isFinite(thickness) || thickness <= 0) return t("validation.thickness");
    if (!Array.isArray(profile.shelves) || !profile.shelves.length) return t("validation.noLegs");
    if (!Array.isArray(profile.bends)) return t("validation.noBends");
    if (profile.shelves.length !== profile.bends.length + 1) return t("validation.geometry");

    const invalidShelfIndex = profile.shelves.findIndex(({ length }) => {
        const value = Number(length);
        return !Number.isFinite(value) || value < thickness;
    });
    if (invalidShelfIndex >= 0) {
        const length = profile.shelves[invalidShelfIndex]?.length;
        return t("validation.leg", { n: invalidShelfIndex + 1, length, min: thickness });
    }

    const invalidAngleIndex = profile.bends.findIndex(({ angle }) => {
        const value = Number(angle);
        return !Number.isFinite(value) || value < 90 || value > 180;
    });
    if (invalidAngleIndex >= 0) {
        const angle = profile.bends[invalidAngleIndex]?.angle;
        return t("validation.angle", { n: invalidAngleIndex + 1, angle });
    }

    return null;
};
