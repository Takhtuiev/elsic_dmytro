// Язык из учётной записи: вошли на другом устройстве — тот же язык
import { useEffect } from "react";
import { useAuth } from "../auth/AuthProvider";
import { changeLanguage } from "./index";

export default function AccountLanguage() {
    const { user } = useAuth();
    const language = user?.settings?.language;
    useEffect(() => { if (language) changeLanguage(language).catch(() => {}); }, [user?.id, language]);
    return null;
}
