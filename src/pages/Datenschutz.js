// Datenschutzerklärung. Inhalt entspricht dem tatsächlichen Aufbau der Website:
// Frontend auf Render, eigene API auf Vercel, Datenbank bei Neon (Frankfurt), Anmeldung per E-Mail/Passwort
// oder Google. Bei Änderungen an Anmeldung, Cookies, gespeicherten Daten oder Dienstleistern hier mitpflegen.
// Kopf und Kontaktdaten gelten für alle Sprachen, der Text steht je Sprache in ./privacy; maßgeblich ist der deutsche
import React from "react";
import { useTranslation } from "react-i18next";
import { Container, Link, Typography } from "@mui/material";
import { H, P } from "./privacy/elements";
import PrivacyDe from "./privacy/PrivacyDe";
import PrivacyEn from "./privacy/PrivacyEn";
import PrivacyUk from "./privacy/PrivacyUk";

const CONTACT_EMAIL = "takhtuiev@gmail.com";

const PAGES = {
    de: { title: "Datenschutzerklärung", updated: "Stand: Dezember 2026", controller: "1. Verantwortlicher", Text: PrivacyDe },
    en: {
        title: "Privacy policy", updated: "As of December 2026", controller: "1. Controller", Text: PrivacyEn,
        note: "This translation is for information. The German version is the authoritative one."
    },
    uk: {
        title: "Захист даних", updated: "Станом на грудень 2026", controller: "1. Відповідальна особа", Text: PrivacyUk,
        note: "Цей переклад — для ознайомлення. Чинною є німецька версія."
    }
};

export default function Datenschutz() {
    const { i18n } = useTranslation();
    const { title, updated, controller, note, Text } = PAGES[i18n.language] ?? PAGES.de;
    return (
        <Container maxWidth="md" sx={{ py: 6 }}>
            <Typography variant="h4" component="h1" gutterBottom>{title}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: note ? 1 : 4 }}>{updated}</Typography>
            {note && <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>{note}</Typography>}

            <H>{controller}</H>
            <P>Verantwortlich für die Verarbeitung personenbezogener Daten auf dieser Website ist:</P>
            <P>
                Dmytro Takhtuiev<br />
                Schäferstraße 81<br />
                41239 Mönchengladbach<br />
                Deutschland<br />
                E-Mail: <Link href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Link>
            </P>
            <Text />
        </Container>
    );
}
