// Сообщение об ошибке запроса на языке интерфейса — по коду, который отдаёт сервер. Английская подробность сервера
// добавляется там, где код общий и она говорит, что именно не так
import i18n from "./index";
import { PASSWORD_MIN_LENGTH } from "../ui/PasswordField";

const WITH_DETAIL = new Set(["invalid_value"]);

export function errorText(error) {
    const key = error?.status === 0 ? "network" : error?.code;
    if (!key || !i18n.exists(`errors.${key}`)) return i18n.t("errors.unknown");
    const text = i18n.t(`errors.${key}`, { min: PASSWORD_MIN_LENGTH });
    return WITH_DETAIL.has(key) && error.message ? `${text} (${error.message})` : text;
}
