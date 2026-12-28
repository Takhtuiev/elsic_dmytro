// Методика расчёта нагрева на языке интерфейса. ?lang=ru — русский текст (языка интерфейса такого нет),
// ?lang=de — немецкий по прежнему адресу страницы; выбор языка в меню сайта важнее
import React, { Suspense, lazy, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

const PAGES = {
    de: lazy(() => import("./HeatingMethodologyPageDe")),
    ru: lazy(() => import("./HeatingMethodologyPageRu"))
};

export default function HeatingMethodology() {
    const { i18n } = useTranslation();
    const [params, setParams] = useSearchParams();
    const shownLanguage = useRef(i18n.language);
    useEffect(() => {
        if (shownLanguage.current === i18n.language) return;
        shownLanguage.current = i18n.language;
        setParams({}, { replace: true });
    }, [i18n.language, setParams]);

    const Page = PAGES[params.get("lang")] ?? PAGES[i18n.language] ?? PAGES.de;
    return <Suspense fallback={null}><Page /></Suspense>;
}
