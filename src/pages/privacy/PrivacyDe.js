// Datenschutzerklärung ab Abschnitt 1 (nach den Kontaktdaten in ../Datenschutz.js). Maßgebliche Fassung: Änderungen
// zuerst hier, dann in PrivacyEn.js und PrivacyUk.js
import React from "react";
import { Bullets, Ext, H, H3, P, StorageTable } from "./elements";

const STORAGE = [
    { name: "sid", type: "Cookie (HttpOnly)", purpose: "Anmeldung: hält Sie angemeldet; enthält nur ein zufälliges Sitzungstoken", duration: "bis zu 30 Tage, verlängert sich bei Nutzung; Löschung bei Abmeldung" },
    { name: "g_oauth", type: "Cookie (HttpOnly)", purpose: "Nur während der Anmeldung mit Google: Schutz des Anmeldevorgangs (state, PKCE)", duration: "10 Minuten, wird nach der Anmeldung gelöscht" },
    { name: "language", type: "Local Storage", purpose: "gewählte Sprache", duration: "bis Sie es im Browser löschen" },
    { name: "colorMode", type: "Local Storage", purpose: "gewähltes Farbschema (hell/dunkel)", duration: "bis Sie es im Browser löschen" },
    { name: "bending.solution.open", type: "Local Storage", purpose: "ob die Details der Berechnung auf- oder zugeklappt sind", duration: "bis Sie es im Browser löschen" },
    { name: "bending.lastPartId", type: "Local Storage", purpose: "Kennung des zuletzt geöffneten oder gespeicherten Teils, damit es beim nächsten Besuch wieder geöffnet wird", duration: "bis Sie es im Browser löschen" }
];

export default function PrivacyDe() {
    return (
        <>
            <P>
                Diese Website ist ein privates, nicht kommerzielles Projekt und wird nicht im Auftrag oder im Namen
                eines Unternehmens betrieben.
            </P>

            <H>2. Überblick</H>
            <P>
                Personenbezogene Daten werden nur verarbeitet, soweit dies für den Betrieb der Website, die Anmeldung,
                die Rechteverwaltung und die von Ihnen genutzten Funktionen (Berechnungen, Material- und
                Maschinenbibliothek, gespeicherte Teile) erforderlich ist.
            </P>
            <P>
                Es findet keine Verarbeitung zu Werbe-, Marketing- oder Analysezwecken statt. Es werden keine
                Analyse- oder Trackingdienste (z. B. Google Analytics, Meta Pixel) eingesetzt. Die Berechnungen
                selbst laufen in Ihrem Browser; dafür werden keine Daten an den Server übertragen.
            </P>

            <H>3. Bereitstellung der Website (Hosting)</H>
            <P>
                Die Website (Programmdateien, Bilder, Schriften) wird über den Dienst Render (Render Services, Inc.,
                USA) bereitgestellt. Beim Aufruf verarbeitet Render technisch notwendige Verbindungsdaten, insbesondere
                IP-Adresse, Datum und Uhrzeit des Zugriffs, aufgerufene Adresse sowie Angaben zu Browser und
                Betriebssystem, und kann diese kurzzeitig in Server-Protokollen speichern.
            </P>
            <P>
                Zweck ist die Auslieferung, Stabilität und Sicherheit der Website. Rechtsgrundlage ist
                Art. 6 Abs. 1 lit. f DSGVO; das berechtigte Interesse liegt im sicheren und funktionsfähigen Betrieb.
                Schriftarten werden von dieser Website selbst geladen, nicht von externen Servern.
            </P>

            <H>4. Benutzerkonto und Anmeldung</H>
            <P>
                Für die Nutzung der Berechnungen ist ein Benutzerkonto erforderlich. Sie können sich mit E-Mail-Adresse
                und Passwort registrieren oder mit Ihrem Google-Konto anmelden (Abschnitt 5). Dabei werden gespeichert:
            </P>
            <Bullets items={[
                "E-Mail-Adresse und Name (soweit angegeben)",
                "Passwort ausschließlich als Hashwert (Verfahren scrypt) – das Passwort selbst wird nicht gespeichert; bei Anmeldung nur über Google gibt es kein Passwort",
                "bei Anmeldung mit Google: Google-Kontokennung, Adresse des Profilbilds, Bestätigung der E-Mail-Adresse",
                "zugewiesene Rollen und Berechtigungen",
                "Zeitpunkt der Registrierung und der letzten Anmeldung",
                "Status des Kontos (aktiv oder gesperrt)",
                "Ihre persönlichen Einstellungen: Sprache, angezeigte Diagramme und Berechnungsparameter (z. B. Pause, Temperaturen, Genauigkeit)"
            ]} />
            <P>
                Zweck ist die Bereitstellung des Kontos und die Zugriffskontrolle auf die Funktionen. Rechtsgrundlage
                ist Art. 6 Abs. 1 lit. b DSGVO (Nutzung der von Ihnen angeforderten Funktionen).
            </P>
            <P>
                Administratoren dieser Website (der Verantwortliche und von ihm berechtigte Personen) sehen in der
                Benutzerverwaltung Name, E-Mail-Adresse, Profilbild, Rollen, Zeitpunkt der Registrierung, der letzten
                Anmeldung und der letzten Aktivität sowie die Anzahl der aktiven Anmeldungen. Sie können Rollen
                vergeben, Konten sperren oder löschen und Anmeldungen beenden.
            </P>

            <H>5. Anmeldung mit Google</H>
            <P>
                Wenn Sie „Mit Google anmelden“ wählen, werden Sie zu Google weitergeleitet (Google Ireland Limited,
                Gordon House, Barrow Street, Dublin 4, Irland; Muttergesellschaft Google LLC, USA). Dort melden Sie
                sich bei Google an; die Verarbeitung durch Google richtet sich nach der{" "}
                <Ext href="https://policies.google.com/privacy">Datenschutzerklärung von Google</Ext>.
            </P>
            <P>
                Nach Ihrer Zustimmung bei Google erhält diese Website von Google: Ihre Google-Kontokennung,
                E-Mail-Adresse (mit Bestätigungsstatus), Namen und die Adresse Ihres Profilbilds. Gibt es bereits ein
                Konto mit dieser E-Mail-Adresse, wird es mit dem Google-Konto verknüpft. Weitere Daten aus Ihrem
                Google-Konto werden nicht abgerufen.
            </P>
            <P>
                Ihr Profilbild wird beim Anzeigen direkt von Servern von Google geladen; dabei erhält Google Ihre
                IP-Adresse und technische Angaben zum Browser.
            </P>
            <P>
                Die Anmeldung mit Google ist freiwillig; Sie können stattdessen E-Mail und Passwort verwenden.
                Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
            </P>

            <H>6. Sitzungen und Schutz vor Missbrauch</H>
            <H3>Anmeldesitzungen</H3>
            <P>
                Nach der Anmeldung wird eine Sitzung angelegt. Ihr Browser erhält ein zufälliges Sitzungstoken im
                Cookie „sid“; in der Datenbank wird nur dessen Hashwert gespeichert, zusammen mit:
            </P>
            <Bullets items={[
                "IP-Adresse bei der Anmeldung",
                "Angaben zu Browser und Gerät (User-Agent)",
                "Zeitpunkt der Anmeldung, der letzten Aktivität und des Ablaufs"
            ]} />
            <P>
                Unter „Mein Konto“ sehen Sie Ihre aktiven Anmeldungen (Gerät, Browser, IP-Adresse, letzte Aktivität)
                und können einzelne oder alle anderen Anmeldungen beenden. Zweck ist die Anmeldung über mehrere
                Seitenaufrufe hinweg und die Erkennung fremder Anmeldungen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b
                DSGVO, für die Sicherheitsangaben (IP-Adresse, Gerät) Art. 6 Abs. 1 lit. f DSGVO.
            </P>
            <H3>Begrenzung von Anmeldeversuchen</H3>
            <P>
                Zum Schutz vor dem Erraten von Passwörtern werden fehlgeschlagene Anmeldeversuche und Registrierungen
                mit der verwendeten E-Mail-Adresse bzw. der IP-Adresse kurzzeitig gespeichert; bei zu vielen Versuchen
                wird die Anmeldung vorübergehend gesperrt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Sicherheit
                der Konten).
            </P>

            <H>7. Bibliothek und gespeicherte Teile</H>
            <P>
                In der Datenbank werden technische Daten gespeichert: Materialien und Maschinen (Bibliothek) sowie von
                Benutzern gespeicherte Teile (Name, Blechdicke, Breite, Schenkel, Biegungen, gewähltes Material,
                Ausrichtung der Ansicht).
            </P>
            <P>
                Diese Bibliothek ist gemeinsam: Alle angemeldeten Benutzer mit Zugriff auf die Berechnungen sehen alle
                gespeicherten Teile. Zu jedem Teil werden <strong>der Name des Erstellers</strong> (soweit angegeben) und
                der Zeitpunkt der letzten Änderung angezeigt; zu Materialien und Maschinen der Name der
                Person, die sie zuletzt geändert hat. Ihre E-Mail-Adresse wird anderen Benutzern nicht angezeigt. Ändern und löschen kann ein Teil nur sein Ersteller oder ein
                Benutzer mit Berechtigung zur Bibliotheksverwaltung.
            </P>
            <P>
                Zweck ist die gemeinsame Arbeit mit denselben Teilen und Parametern und die Nachvollziehbarkeit von
                Änderungen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO und für die Anzeige des Erstellers
                Art. 6 Abs. 1 lit. f DSGVO.
            </P>

            <H>8. Server-Schnittstelle und Datenbank</H>
            <P>
                Anmeldung, Benutzerverwaltung, Bibliothek und Teile werden über eine eigene Server-Schnittstelle
                verarbeitet, die bei Vercel (Vercel Inc., USA) betrieben wird. Die Server-Funktionen laufen in
                Frankfurt am Main (Region fra1). Vercel verarbeitet dabei jede Anfrage an diese Schnittstelle
                einschließlich IP-Adresse und übermittelter Daten und kann technische Protokolle führen.
            </P>
            <P>
                Die Daten werden in einer PostgreSQL-Datenbank des Dienstes Neon (Neon, Inc., USA) gespeichert. Der
                Datenbankserver befindet sich in Frankfurt am Main (Rechenzentrum von Amazon Web Services, Region
                eu-central-1).
            </P>

            <H>9. Cookies und lokale Speicherung</H>
            <P>
                Es werden ausschließlich technisch erforderliche Cookies und Einträge im lokalen Speicher des Browsers
                verwendet (§ 25 Abs. 2 Nr. 2 TDDDG); eine Einwilligung ist dafür nicht erforderlich. Es werden keine
                Cookies zu Werbe- oder Trackingzwecken gesetzt.
            </P>
            <StorageTable columns={["Name", "Art", "Zweck", "Speicherdauer"]} rows={STORAGE} />

            <H>10. Empfänger</H>
            <P>Personenbezogene Daten werden nur an folgende Dienstleister übermittelt, die sie in meinem Auftrag bzw. für den jeweiligen Zweck verarbeiten:</P>
            <Bullets items={[
                "Render Services, Inc. (USA) – Bereitstellung der Website",
                "Vercel Inc. (USA) – Betrieb der Server-Schnittstelle, Ausführung in Frankfurt am Main",
                "Neon, Inc. (USA) – Datenbank, Speicherort Frankfurt am Main",
                "Google Ireland Limited / Google LLC – nur bei Anmeldung mit Google und Anzeige des Google-Profilbilds"
            ]} />
            <P>
                Innerhalb der Website sehen andere angemeldete Benutzer die in Abschnitt 7 genannten Angaben zu
                gespeicherten Teilen; Administratoren die in Abschnitt 4 genannten Kontodaten. Eine Weitergabe an
                sonstige Dritte findet nicht statt.
            </P>

            <H>11. Übermittlung in Drittländer</H>
            <P>
                Die genannten Dienstleister haben ihren Sitz in den USA oder gehören zu Unternehmen mit Sitz in den
                USA; eine Verarbeitung dort ist möglich. Soweit ein Anbieter nach dem EU-US Data Privacy Framework
                zertifiziert ist, erfolgt die Übermittlung auf Grundlage des Angemessenheitsbeschlusses der
                Europäischen Kommission (Art. 45 DSGVO), im Übrigen auf Grundlage von Standardvertragsklauseln
                (Art. 46 Abs. 2 lit. c DSGVO).
            </P>

            <H>12. Speicherdauer</H>
            <Bullets items={[
                "Benutzerkonto: bis zur Löschung des Kontos.",
                "Anmeldesitzungen: bis zur Abmeldung oder bis zum Ablauf, höchstens 30 Tage nach der letzten Verlängerung; abgelaufene Sitzungen werden regelmäßig gelöscht.",
                "Fehlgeschlagene Anmeldeversuche: etwa 24 Stunden; nach erfolgreicher Anmeldung werden die Versuche zu dieser E-Mail-Adresse gelöscht.",
                "Server-Protokolle bei Render und Vercel: nach den Fristen der jeweiligen Anbieter, in der Regel wenige Tage bis Wochen.",
                "Gespeicherte Teile, Materialien und Maschinen: bis sie in der Bibliothek gelöscht werden."
            ]} />
            <P>
                Wird ein Benutzerkonto gelöscht, werden die Kontodaten, Rollen und alle Sitzungen gelöscht. Vom Benutzer
                gespeicherte Teile bleiben als Teil der gemeinsamen Bibliothek erhalten, jedoch ohne Bezug zum
                gelöschten Konto (der Name des Erstellers wird nicht mehr angezeigt). Möchten Sie,
                dass Ihre Teile ebenfalls gelöscht werden, teilen Sie dies bitte mit. Die Löschung Ihres Kontos können
                Sie per E-Mail an die oben genannte Adresse beantragen.
            </P>

            <H>13. Datensicherheit</H>
            <P>
                Alle Verbindungen sind verschlüsselt (HTTPS). Passwörter werden nur als Hashwert gespeichert,
                Sitzungstoken nur als Hashwert. Das Sitzungs-Cookie ist für Skripte nicht lesbar (HttpOnly) und wird
                nur an diese Website gesendet; ändernde Anfragen sind gegen Fälschung von fremden Seiten geschützt.
                Der Zugriff auf Funktionen und Daten ist über Rollen und Berechtigungen geregelt.
            </P>

            <H>14. Pflicht zur Bereitstellung, keine automatisierte Entscheidung</H>
            <P>
                Sie sind nicht verpflichtet, Daten bereitzustellen. Ohne Benutzerkonto können die Berechnungen jedoch
                nicht genutzt werden. Eine automatisierte Entscheidungsfindung einschließlich Profiling
                (Art. 22 DSGVO) findet nicht statt.
            </P>

            <H>15. Ihre Rechte</H>
            <P>Sie haben nach Maßgabe der gesetzlichen Voraussetzungen das Recht auf:</P>
            <Bullets items={[
                "Auskunft über die zu Ihnen gespeicherten Daten (Art. 15 DSGVO)",
                "Berichtigung unrichtiger Daten (Art. 16 DSGVO) – Ihren Namen und Ihr Passwort können Sie unter „Mein Konto“ selbst ändern",
                "Löschung (Art. 17 DSGVO)",
                "Einschränkung der Verarbeitung (Art. 18 DSGVO)",
                "Datenübertragbarkeit (Art. 20 DSGVO)"
            ]} />
            <P>
                <strong>Widerspruchsrecht (Art. 21 DSGVO):</strong> Soweit die Verarbeitung auf Art. 6 Abs. 1 lit. f
                DSGVO beruht, können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit
                widersprechen.
            </P>
            <P>Zur Ausübung Ihrer Rechte genügt eine E-Mail an die oben genannte Adresse.</P>

            <H>16. Beschwerderecht bei einer Aufsichtsbehörde</H>
            <P>
                Sie haben das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren. Für diese Website
                zuständig ist die Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen
                (<Ext href="https://www.ldi.nrw.de">www.ldi.nrw.de</Ext>).
            </P>

            <H>17. Änderungen dieser Datenschutzerklärung</H>
            <P>
                Diese Datenschutzerklärung wird angepasst, wenn sich die Funktionen der Website, die eingesetzten
                Dienstleister oder die rechtlichen Anforderungen ändern. Maßgeblich ist die auf dieser Website
                veröffentlichte aktuelle Fassung.
            </P>
        </>
    );
}
