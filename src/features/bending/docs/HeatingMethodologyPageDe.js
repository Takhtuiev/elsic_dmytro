// Methodik der Wärmeberechnung (DE). Die Seiten De, En, Uk und Ru beschreiben das Modell aus
// simulation/heating2DModel.js und werden gemeinsam aktualisiert; die Formeln stehen in formulas.js.
// Regel: jede übernommene Methode und Formel mit Literaturverweis [n]; eigene Lösungen als für diese
// Aufgabe entwickelt gekennzeichnet; Abkürzungen bei der ersten Verwendung ausgeschrieben
import React from "react";
import { Bullets, Cite, CrossSectionFigure, Formula, Legend, M, MethodologyPage, Note, P, REFERENCES, Steps } from "./MethodologyLayout";
import { FORMULAS } from "./formulas";

const OWN = "für diese Aufgabe entwickelt";

const PARTS = [
    "Teil A · Aufgabe und wissenschaftliche Grundlage",
    "Teil B · Physikalisches Modell",
    "Teil C · Ergebnisgrößen",
    "Teil D · Numerische Lösung und Genauigkeit",
    "Teil E · Annahmen und Validierung"
];

const sections = [
    {
        part: PARTS[0],
        title: "Was berechnet wird",
        content: (
            <>
                <P first>
                    Die Platte wird in der Maschine beidseitig erwärmt: über und unter ihr liegen Heizkästen mit
                    Rohrheizkörpern, die Wärme tritt durch einen schmalen Schlitz des Kastens aus. Erwärmt wird der
                    Streifen unter dem Schlitz — an ihm wird die Platte anschließend gebogen. Die Berechnung verfolgt die
                    Temperatur im Querschnitt „Dicke × Breite“ während der Erwärmung und während der Pause zwischen
                    Erwärmung und Biegen.
                </P>
                <P>Ergebnisse der Berechnung:</P>
                <Bullets
                    items={[
                        "Heizzeit bis zum vorgegebenen Ziel (oder das Temperaturfeld nach einer vorgegebenen Zeit);",
                        "Temperaturverteilung über Dicke und Breite am Ende der Erwärmung und im Moment des Biegens;",
                        "Breite der Biegezone — des Streifens, in dem die gesamte Dicke ausreichend zum Umformen erwärmt ist;",
                        "Temperaturdifferenz im Querschnitt, Temperatur der Heizkörper über der Zeit;",
                        "Abschätzung des numerischen Rechenfehlers in Kelvin."
                    ]}
                />
                <P>
                    Eingangsdaten: Werkstoff (thermophysikalische Eigenschaften und Kenntemperaturen), Maschine
                    (Geometrie der Heizkästen, Parameter der Heizkörper und des Reglers, Wärmeübergang), Plattendicke
                    und Berechnungsparameter (Heizziel, Pausendauer, Hallentemperaturen, Genauigkeit).
                </P>
            </>
        )
    },
    {
        part: PARTS[0],
        title: "Wissenschaftliche Grundlage und Anpassung an Heizkästen",
        content: (
            <>
                <P first>
                    Grundlage der Methodik sind die Arbeiten von Buffel et al. (KU Leuven) zur experimentellen und numerischen Untersuchung der Erwärmung thermoplastischer
                    Platten beim Thermoformen: Buffel et al. (2015) <Cite k="buffel2015" /> und Buffel et al. (2017){" "}
                    <Cite k="buffel2017" />. Dort wird die Temperatur über die Plattendicke mit einem
                    Finite-Differenzen-Modell berechnet; der Strahler wirkt als Randbedingung an der Oberfläche, ins
                    Innere gelangt die Wärme durch Wärmeleitung. Die Rechnung ist mit Messungen verglichen.
                </P>
                <P>
                    In diesen Arbeiten bestrahlen die Strahler die Platte flächig gleichmäßig, ein eindimensionales (1D)
                    Modell über die Dicke genügt. In der Biegemaschine ist es anders: Der Schlitz des Kastens ist schmal
                    (im Maschinenkatalog 10 mm) und nah an der Platte, Einstrahlung und Heißluft ändern sich über
                    die Breite stark, und die Wärme fließt aus dem erwärmten Streifen seitlich ab. Deshalb ist das Modell
                    zweidimensional (2D). Von Buffel et al. <Cite k={["buffel2015", "buffel2017"]} /> übernommen ist der
                    physikalische Ansatz: Randbedingung an der Oberfläche, Wärmeleitung im Inneren, Prüfung durch
                    Messungen. Zweidimensionaler Ansatz, Heizgeometrie, Randbedingungen und numerisches Verfahren sind{" "}
                    {OWN}.
                </P>
                <Note title="Annahme zur Strahlungsabsorption">
                    Die PVC-Platte gilt als undurchlässig: Die Strahlung des Heizkörpers wird an der Oberfläche
                    absorbiert, ein Eindringen in die Tiefe wird nicht modelliert — wie im Finite-Differenzen-Modell von
                    Buffel et al. (2015) <Cite k="buffel2015" />. Die Autoren vergleichen Halogen- und Keramikstrahler
                    und führen die tiefere Wirkung der Halogenstrahler auf deren kurzwellige Strahlung zurück. Ein
                    Rohrheizkörper strahlt wie ein Keramikstrahler langwellig, für ihn liegt die Annahme näher an der
                    Realität. Es ist eine Modellannahme, keine Behauptung, dass in der Tiefe gar keine Absorption
                    stattfindet.
                </Note>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Rechengebiet",
        content: (
            <>
                <CrossSectionFigure
                    labels={{ axis: "Symmetrieachse, y = 0", slot: "Schlitz 2a", heaterBox: ["Heizkasten (Alu-Profil)", "mit Rohrheizkörper"], sheet: "Platte", radiation: "Strahlung" }}
                    caption="Querschnitt der Maschine, Blick entlang des Rohrheizkörpers (nicht maßstäblich): über und unter der Platte Heizkästen mit Rohrheizkörpern, Strahlung durch den Schlitz, erwärmter Streifen und Biegezone."
                />
                <P first>
                    Berechnet wird der Querschnitt der Platte: <M>x</M> über die Dicke (ab der Oberseite),{" "}
                    <M>y</M> über die Breite ab der Schlitzachse. Längs des Heizkörpers gilt die Platte als lang: Eine
                    Temperaturänderung in dieser Richtung wird nicht berücksichtigt. Der Querschnitt ist symmetrisch zur
                    Schlitzachse, berechnet wird die Hälfte; auf der Achse gilt die Symmetriebedingung{" "}
                    <M>{String.raw`\partial T/\partial y = 0`}</M> (kein Wärmestrom durch die Symmetrieebene){" "}
                    <Cite k="holman" />.
                </P>
                <P>
                    Die Breite des Gebiets wird nicht vorgegeben, sondern wächst während der Rechnung ({OWN}). Die
                    Heizzone reicht von der Achse bis zum Ende des Heißluftübergangs am Schlitz (siehe Abschnitt 6).
                    Dahinter werden die Plattenspalten eindimensional, nur über die Dicke, gerechnet: ihre eigene
                    Erwärmung durch die Kästen ohne seitliche Wärme. Weicht die äußerste Spalte des 2D-Gebiets merklich
                    von ihrem 1D-Zwilling ab (die seitliche Wärme hat den Rand erreicht), wird das Gebiet um weitere
                    Spalten mit der Temperatur aus ihrer 1D-Historie verlängert, und zwar um die Strecke, die die Wärme
                    in einem Zeitschritt zurücklegt. Eine fest vorgegebene Breitengrenze gibt es nicht: Das Gebiet
                    wächst, solange die seitliche Wärme das Ergebnis merklich beeinflusst.
                </P>
                <P>
                    Es gibt auch einen eindimensionalen Modus: nur die Dicke auf der Schlitzachse, ohne seitlichen
                    Wärmeabfluss. Er ist schneller, überschätzt aber die Erwärmung der Achse und liefert keine
                    Biegezonenbreite.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Wärmeleitungsgleichung und Werkstoffeigenschaften",
        content: (
            <>
                <Formula
                    title="Instationäre Wärmeleitung im Querschnitt"
                    tex={FORMULAS.conduction}
                    source={<>Quelle: Wärmeleitungsgleichung (Fourier-Gesetz) im zweidimensionalen Fall ohne innere Wärmequellen <Cite k="holman" />.</>}
                >
                    Dichte <M>\rho</M> und Wärmeleitfähigkeit <M>\lambda</M> sind Konstanten aus dem
                    Werkstoffkatalog; die spezifische Wärmekapazität hängt von der Temperatur ab.
                </Formula>
                <P>
                    Beim Glasübergang steigt die Wärmekapazität eines amorphen Polymers, auch von PVC, sprunghaft{" "}
                    <Cite k="wunderlich" />. Der Sprung wird durch den Faktor <M>k_g</M> (Werkstoff: Sprung der Wärmekapazität bei Tg) und
                    die Übergangsbreite <M>w</M> um die Glasübergangstemperatur <M>T_g</M> beschrieben: unterhalb{" "}
                    <M>{String.raw`c_p=c_{p0}`}</M>, oberhalb <M>{String.raw`k_g\,c_{p0}`}</M>, dazwischen linear
                    (linearer Übergang — {OWN}). Zweckmäßig über die Überschussenthalpie:
                </P>
                <Formula
                    title="Wärmekapazität im Glasübergang"
                    tex={FORMULAS.heatCapacity}
                    source={<>Quelle: Sprung der Wärmekapazität beim Glasübergang — <Cite k="wunderlich" />; Wärmekapazität des Schritts als Differenzenquotient der Enthalpie (Methode der scheinbaren Wärmekapazität) — <Cite k="voller" />. Form des Übergangs — {OWN}.</>}
                >
                    <M>{String.raw`T_{1,2}=T_g\mp w/2`}</M>, <M>{String.raw`\Delta c_p=c_{p0}\,(k_g-1)`}</M>. Im
                    Zeitschritt wird die Sekante <M>{String.raw`\bar c_p`}</M> zwischen alter und neuer Temperatur
                    verwendet — die Übergangsenergie bleibt exakt erhalten, auch wenn ein Knoten den ganzen Übergang in
                    einem Schritt durchläuft.
                </Formula>
                <P>Die Kenntemperaturen des Werkstoffs werden so verwendet:</P>
                <Bullets
                    items={[
                        <><M>T_g</M> — Glasübergang (Sprung der Wärmekapazität; Grenze der Biegezone, wenn keine minimale Umformtemperatur angegeben ist);</>,
                        <><b>minimale und maximale Umformtemperatur</b> — Biegebereich nach Angaben des Werkstoffherstellers; standardmäßig ist das Heizziel dessen Mitte;</>,
                        <><b>Zersetzungstemperatur</b> — Schutzgrenze nach Angaben des Herstellers (Abschnitt 8);</>,
                        <><b>Emissionsgrad</b> <M>{String.raw`\varepsilon_s`}</M> der Oberfläche — im Strahlungsaustausch.</>
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Heizkörpertemperatur und Regler",
        content: (
            <>
                <P first>
                    Der Regler hält die Solltemperatur an seinem Fühler, der Heizkörper selbst ist heißer. Der
                    Zusammenhang wird durch den Faktor <M>k_h</M> (Maschine: Temperaturfaktor des Heizkörpers) beschrieben. Ein
                    Zweipunktregler oder PID-Regler (Proportional-Integral-Differential-Regler) erzeugt periodische
                    Schwankungen der Heizkörpertemperatur. Deren Modell ist {OWN}: Die Schwankungen werden durch
                    Amplitude, Periode, Phase und Form beschrieben, die aus einer Temperaturaufzeichnung an der Maschine
                    bestimmt werden.
                </P>
                <Formula
                    title="Heizkörpertemperatur über der Zeit"
                    tex={FORMULAS.heaterTemperature}
                    source={<>Modell — {OWN}.</>}
                >
                    <M>T_a</M> — Lufttemperatur der Halle, <M>{String.raw`T_{reg}`}</M> — Sollwert des Reglers,{" "}
                    <M>A</M>, <M>P</M>, <M>\varphi</M> — Amplitude, Periode und Phase der Schwankung. Form <M>s</M>:
                    bei <M>{String.raw`s\to 0`}</M> Sinus, bei <M>s=1</M> Dreieck (gerade Heiz- und Abkühlabschnitte).
                    Oberer und unterer Heizkörper schwanken jeweils eigen; der gemeinsame Phasenversatz der Maschine
                    bestimmt, wann die Platte in den Reglerzyklus gelangt.
                </Formula>
                <P>
                    In der Produktion ist dieser Zeitpunkt zufällig. Deshalb wird die Hauptrechnung mit der mittleren
                    Heizkörpertemperatur ohne Schwankungen geführt: Ihr Ergebnis stimmt praktisch mit dem Mittel über
                    alle Phasen überein (an der Maschine der Linie 1 bei 2–8 mm Dicke innerhalb von 0,5 s Heizzeit und
                    0,4 K Spitzentemperatur), da die Nichtlinearität der Strahlung bei einer Amplitude von einigen
                    zehn Grad das Mittel kaum verschiebt. Danach durchläuft das Programm im Hintergrund den ganzen
                    Reglerzyklus mit Schwankungen, bei derselben Heizzeit wie in der Hauptrechnung (an der Maschine wird
                    die Zeit eingestellt). Die Phasen der Extremfälle werden mit Rechnungen nur über die Dicke (1D)
                    gesucht: Sie sind um ein Vielfaches günstiger, und die Phasen der Extrema in der Plattenmitte sind
                    fast dieselben wie in 2D (Versatz 0–1 s). Die Abhängigkeit von der Phase ist glatt und periodisch
                    (die Platte glättet die Schwankungen der Heizkörper); sie wird durch ein trigonometrisches Polynom
                    aus 16 gleichmäßigen Phasen je kürzester Reglerperiode rekonstruiert, und alle Extrema werden
                    daraus auf einmal bestimmt. Die Temperatur der heißen Oberfläche wird für Ober- und Unterseite
                    getrennt rekonstruiert: Ihr Maximum hat einen Knick dort, wo die andere Seite heißer wird. Danach
                    wird bei jeder gefundenen Phase eine volle 2D-Rechnung ausgeführt. Jede liefert alle Größen auf
                    einmal; an diesen Punkten wird geprüft, ob 2D die Form der 1D-Kurve wiedergibt (2D ≈ a + b·1D
                    innerhalb der Rechengenauigkeit). Wenn ja, ist die gefundene Phase richtig; wenn nicht, werden die
                    Nachbarphasen geprüft und in Richtung der besseren weitergesucht. Der Knick der
                    heißen Oberfläche ist in 2D stärker verschoben (die Plattenränder wirken auf Ober- und Unterseite
                    unterschiedlich) und wird mit dem Sekantenverfahren über die Temperaturdifferenz von Ober- und
                    Unterseite verfeinert. Haben die Regler des oberen und des unteren Heizkörpers verschiedene
                    Perioden, ist ihr gemeinsamer Zyklus sehr lang. Dann wird jeder Heizkörper einzeln über seine
                    eigene Periode gerechnet, die Abweichungen werden addiert, und die besten Phasen werden mit einer
                    genauen Rechnung über die Dicke mit den Schwankungen beider Heizkörper geprüft ({OWN}). Prüfung
                    durch vollständiges Durchrechnen der Phasen in 2D: Abweichung höchstens 0,07 K bei 4–13
                    Rechnungen der Erwärmung. Die Pause wird dabei nur gerechnet, wenn das Ziel die Temperatur beim Biegen ist: Die übrigen Größen hängen nicht von ihr ab. Ergebnis ist der Bereich der Höchsttemperatur der heißen
                    Oberfläche während
                    der gesamten Heizung (nicht nur an ihrem Ende: bei schwankenden Heizkörpern kann die Oberfläche
                    die verbotene Zone durchlaufen und bis zum Ende wieder abkühlen) sowie der Bereich der Größe,
                    mit der das Heizziel vorgegeben ist: der mittleren Temperatur beim Biegen, des kältesten Punkts über
                    die Dicke oder der heißen Oberfläche am Ende der Heizung (bei vorgegebener Zeit: des kältesten
                    Punkts). Er zeigt, wie weit die Platte vom Ziel abweicht — von der günstigsten bis zur ungünstigsten Phase. Überschreitet die Oberfläche bei
                    ungünstiger Phase die Zersetzungstemperatur des Werkstoffs, erscheint eine Warnung. Alle Diagramme
                    lassen sich für die Phase jedes gefundenen Extremfalls neu berechnen.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Wärmeübergang in der Heizzone",
        content: (
            <>
                <P first>
                    An Ober- und Unterseite der Platte setzt sich der Wärmestrom zusammen aus der Strahlung des
                    Heizkörpers und der Kastenwände durch den Schlitz, dem Strahlungsaustausch mit den Außenflächen des
                    Profils und mit der Umgebung sowie der Konvektion. Jeder Heizkörper hat sein Kastenprofil und eigene
                    Parameter (beim unteren werden nicht angegebene vom oberen übernommen).
                </P>
                <Formula
                    title="Wärmestrom in die Oberfläche"
                    tex={FORMULAS.surfaceFlux}
                    source={<>Quelle: Strahlungsaustausch grauer Körper nach dem Stefan-Boltzmann-Gesetz mit Einstrahlzahlen und konvektiver Wärmeübergang nach dem Newtonschen Abkühlungsgesetz <Cite k="holman" />. Faktor <M>G</M>, Wandhelligkeit <M>c</M> und Aufteilung der Halbkugel in Heizkörper, Wände, Profil und Umgebung — {OWN}.</>}
                />
                <Legend
                    items={[
                        [String.raw`\sigma`, "Stefan-Boltzmann-Konstante;"],
                        [String.raw`F_h,\,F_w,\,F_p`, "Anteile der Halbkugel eines Plattenpunkts (abhängig von y), die der Heizkörper, die durch den Schlitz sichtbaren Kastenwände und die Außenflächen des Profils einnehmen; der Rest ist Umgebung;"],
                        [String.raw`c`, "Helligkeit der Wände im Schlitz relativ zum Heizkörper, 0 bis 1 (Kastenprofil: Wandhelligkeit c);"],
                        [String.raw`T_p`, "Temperatur der Außenflächen des Profils;"],
                        [String.raw`\varepsilon_{eff},\,\varepsilon_{p,eff}`, "effektive Emissionsgrade der Paare „Heizkörper — Platte“ und „Profil — Platte“ (graue Flächen);"],
                        [String.raw`G`, "Strahlungsfaktor (Maschine: Strahlungsfaktor): Korrektur für Ungenauigkeit von Temperatur und Emissionsgrad des Heizkörpers und Verluste; effektiver Parameter, aus Messungen bestimmt;"],
                        [String.raw`T_{sur}`, "Temperatur der umgebenden Flächen — Wände, Maschinengestell (Berechnungsparameter: Umgebungsstrahlung);"],
                        [String.raw`H(y),\,T_{air}(y)`, "Wärmeübergangskoeffizient und Lufttemperatur an der Oberfläche."]
                    ]}
                />
                <Formula
                    title="Geometrie des Heizkastens und Strahlungsanteile"
                    tex={FORMULAS.viewFactors}
                    source={<>Quelle: Methode der gekreuzten Fäden nach Hottel für zweidimensionale Geometrie mit abschattenden Flächen — der von einem unendlich schmalen Streifen sichtbare Anteil der Halbkugel ist <M>{String.raw`\tfrac12\Delta\sin\varphi`}</M> über das Winkelintervall <Cite k="modest" />; <M>{String.raw`\varepsilon_{eff}`}</M> — Austausch zwischen zwei grauen Flächen <Cite k="holman" />. Durchlauf der Intervalle nach Ereignissen — {OWN}.</>}
                >
                    Der Heizkasten wird im Katalog der Kastenprofile durch seinen Querschnitt
                    beschrieben. Die Wand ist ein Polygonzug des halben Querschnitts (Wandkontur, Punkte{" "}
                    <M>(y,\,x)</M>: <M>y</M> — quer von der Schlitzachse, <M>x</M> — von den Lippenenden nach oben in den
                    Kasten), die zweite Hälfte ist gespiegelt. Der Heizkörper ist ein Oval auf der Schlitzachse: Breite und
                    Höhe, Unterkante im Versatz über den Lippenenden; die Enden sind Halbkreise. Die Platte liegt
                    im Abstand <M>h</M> von den Lippenenden (Maschine: Abstand zur Platte).
                    Vom Plattenpunkt aus werden die Richtungen <M>{String.raw`\varphi`}</M> zur Normalen durch
                    „Ereignisse“ in Intervalle geteilt: Richtungen zu den Ecken der Kontur und Tangenten an den
                    Heizkörper. Innerhalb eines Intervalls trifft der Strahl zuerst immer dasselbe Hindernis{" "}
                    <M>{String.raw`j_k`}</M>: den Heizkörper, eine Wand von innen (der Strahl trat durch den Schlitz ein),
                    eine Außenfläche des Profils oder nichts (Umgebung). Die Summe ist daher exakt, ohne Näherung der
                    Form; die Abschattung durch Lippen, Schrägen und den Heizkörper selbst wird automatisch erfasst. Für
                    die frühere Anordnung — ebener Schlitz und Heizkörper aus zwei Rohren — stimmt die Rechnung mit den
                    analytischen Formeln bis auf Rundungsgenauigkeit überein.
                </Formula>
                <Formula
                    title="Temperatur der Außenflächen des Profils"
                    tex={FORMULAS.profileTemperature}
                    source={<>{OWN}: lineare Kopplung der Profilerwärmung an die Erwärmung des Heizkörpers im eingeschwungenen Zustand; der Koeffizient <M>{String.raw`\beta`}</M> wird mit einer Messung bestimmt.</>}
                >
                    Das Profil ist massiv und erwärmt sich über Dutzende Minuten, daher glättet es die Schwankungen des
                    Reglers: <M>{String.raw`\bar T_h`}</M> ist die mittlere Heizkörpertemperatur über den Zyklus. Die
                    Erwärmung des Profils über die Luft ist proportional zur Erwärmung des Heizkörpers; der Anteil{" "}
                    <M>{String.raw`\beta`}</M> (Kastenprofil: Profilerwärmung β) hängt von der Bauart des Kastens ab, nicht vom Betrieb,
                    und wird mit einem Thermoelement an der Außenfläche der warmgelaufenen Maschine bestimmt. Ohne Angabe
                    hat das Profil Lufttemperatur: Es wirkt trotzdem auf die Platte, indem es deren Strahlung reflektiert
                    (<M>{String.raw`\varepsilon_p`}</M> von Aluminium ist klein). Bei den ersten Teilen nach dem Einschalten
                    ist das Profil noch kalt — für sie überschätzt die Rechnung die Wärmezufuhr der Außenflächen etwas.
                </Formula>
                <Formula
                    title="Obergrenze des Faktors G"
                    tex={FORMULAS.gainLimit}
                    source={<>Folgt aus dem Stefan-Boltzmann-Gesetz: Der Schlitz kann nicht mehr abstrahlen als ein schwarzer Körper mit der Heizkörpertemperatur, der den ganzen Schlitz ausfüllt <Cite k="holman" />. Prüfung in der Rechnung — {OWN}.</>}
                >
                    <M>G</M> kann etwas größer als 1 sein, aber nicht größer als diese Grenze. Ohne Wandhelligkeit{" "}
                    (<M>c=0</M>) liegt die Grenze für einen Schlitz von 10 mm, einen Abstand von 8 mm und einen
                    Heizkörper 6×12 mm, um 2 mm zurückgesetzt, bei etwa 1,6; mit wachsendem <M>c</M> nähert sie sich{" "}
                    <M>{String.raw`\varepsilon_s/\varepsilon_{eff}\approx1{,}1`}</M>. Ist <M>G</M> größer als die
                    Grenze, gibt die Rechnung eine Warnung aus: Beim Abgleich liegt der Fehler dann in einem anderen
                    Parameter — Temperatur oder Emissionsgrad des Heizkörpers oder Wandhelligkeit.
                </Formula>
                <Formula
                    title="Konvektion: Heißluft über dem Schlitz"
                    tex={FORMULAS.hotAir}
                    source={<>Modell der Heißluftzone — {OWN}; die Parameter <M>h_b</M>, <M>h_a</M>, <M>c</M> sind effektiv und werden aus Messungen bestimmt.</>}
                >
                    Unter dem Schlitz — Heißluft des Kastens mit dem Koeffizienten <M>h_b</M>, entfernt — Hallenluft mit{" "}
                    <M>h_a</M>; der Übergang ist stetig, seine Breite proportional zum Abstand{" "}
                    (<M>c</M> — Maschine: Ausbreitung der Heißluft). Das Übergangsende <M>a+c\,h</M> ist die Grenze der Heizzone
                    über die Breite.
                </Formula>
                <P>
                    Einstrahlung und Heißluft ändern sich über die Breite auf einer Skala kleiner als die Gitterweite.
                    Deshalb wird die Wärmezufuhr jeder Zelle nicht als Wert im Knoten, sondern als Mittel über die Zelle
                    genommen, mit Korrektur für die Temperaturänderung innerhalb der Zelle ({OWN}). Das Mittel wird mit
                    Gauß-Legendre-Quadratur über vier Punkte <Cite k="press" /> abschnittsweise zwischen den
                    Knickstellen der Funktionen berechnet.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Pause: von der Erwärmung bis zum Biegen",
        content: (
            <>
                <Steps
                    items={[
                        { title: "Erwärmung", detail: "bis zum Ziel oder vorgegebene Zeit" },
                        { title: "Pause", detail: "Entnahme, Transport" },
                        { title: "Biegen", detail: "Temperaturfeld in diesem Moment" }
                    ]}
                />
                <P>
                    Nach der Erwärmung verlässt die Platte die Maschine: Die Wärmezufuhr der Heizkörper endet, beide
                    Oberflächen geben über die ganze Breite Wärme an Luft und Umgebung ab:
                </P>
                <Formula
                    title="Wärmestrom in der Pause"
                    tex={FORMULAS.pauseFlux}
                    source={<>Quelle: Konvektion nach dem Newtonschen Abkühlungsgesetz und Abstrahlung einer grauen Oberfläche an die Umgebung <Cite k="holman" />.</>}
                >
                    <M>h_p</M> — Wärmeübergangskoeffizient beim Transport (Berechnungsparameter: Pause vor dem
                    Biegen → Konvektion an Luft).
                </Formula>
                <P>
                    In der Pause kühlt die Oberfläche ab, während sich die Temperatur über die Dicke ausgleicht: Wärme
                    fließt aus den noch heißen Schichten in die kälteren. Deshalb wird die Biegezone aus dem Feld im Moment des
                    Biegens bestimmt, nicht am Ende der Erwärmung, und die Pausendauer beeinflusst das Ergebnis direkt.
                </P>
            </>
        )
    },
    {
        part: PARTS[2],
        title: "Ende der Erwärmung und Schutz vor Zersetzung",
        content: (
            <>
                <P first>Das Heizziel wird in den Berechnungsparametern gewählt:</P>
                <Bullets
                    items={[
                        <><b>Mittel beim Biegen</b> (Standard) — im Moment des Biegens (nach der Pause) liegt das Temperaturprofil über die Dicke so nah wie möglich an der vorgegebenen Temperatur, standardmäßig an der Mitte des Umformbereichs des Werkstoffs: Die mittlere Temperatur über die Dicke auf der Achse ist gleich dieser Temperatur. Die Heizzeit wird mit Rechnungen auf groben Gittern gesucht, danach folgt eine vollständige Rechnung. Die verbleibende Abweichung — meist Bruchteile einer Sekunde Heizzeit — wird durch Verschieben des Heizendes beseitigt: Die Temperaturen werden mit der Rate umgerechnet, mit der sie von der Heizzeit abhängen. Ist die Verschiebung dafür zu groß, wird die vollständige Rechnung wiederholt. Liegt ein Teil der Dicke außerhalb des Bereichs, erscheint eine Warnung ({OWN});</>,
                        <><b>Mindesttemperatur</b> — der kälteste Punkt über die Dicke auf der Schlitzachse erreicht das Ziel. Das Minimum wird am stetigen Profil bestimmt — kubische Interpolation über die vier nächsten Knoten, nicht nur an den Knoten ({OWN});</>,
                        <><b>Oberfläche</b> — die heißere Oberfläche auf der Achse erreicht das Ziel;</>,
                        <><b>Zeit</b> — die Erwärmung dauert die vorgegebene Zeit.</>
                    ]}
                />
                <Formula
                    title="Kriterium der minimalen Temperatur"
                    tex={FORMULAS.minCriterion}
                    source={<>Kriterium und Standardziel (Mitte des Umformbereichs) — {OWN}.</>}
                />
                <P>
                    Überschreitet die Temperatur an irgendeinem Punkt die Zersetzungstemperatur des Werkstoffs, wird das
                    Ergebnis mit einer Warnung versehen. Mit der Option „Bei Höchsttemperatur stoppen“ endet die Rechnung im
                    Moment des Erreichens der Grenze (der Schritt wird genau darauf angepasst). Die Zersetzungstemperatur
                    ist eine Schutzgrenze, kein Heizziel.
                </P>
            </>
        )
    },
    {
        part: PARTS[2],
        title: "Biegezone",
        content: (
            <>
                <P first>
                    Gebogen werden kann dort, wo die gesamte Dicke nicht kälter als die minimale Umformtemperatur ist:
                    Unterhalb dieser, aber oberhalb des Glasübergangs ist der Werkstoff noch steif, das Biegen
                    hinterlässt Spannungen. Deshalb wird für jeden Querschnitt über die Breite der kälteste Punkt über
                    die Dicke im Moment des Biegens herangezogen, auch zwischen den Gitterknoten:
                </P>
                <Formula
                    title="Halbe Breite der Biegezone"
                    tex={FORMULAS.bendZone}
                    source={<>Kriterium — {OWN}; <M>{String.raw`T_{f,min}`}</M> — nach Angaben des Werkstoffherstellers.</>}
                >
                    Breite der Zone — <M>2b</M>. Ist keine minimale Umformtemperatur angegeben, gilt die Grenze{" "}
                    <M>T_g</M>.
                </Formula>
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Numerisches Verfahren",
        content: (
            <>
                <Bullets
                    items={[
                        <><b>Ortsdiskretisierung</b> — konservatives Kontrollvolumen-Schema auf ungleichmäßigen Gittern über Dicke und Breite <Cite k="patankar" />. Die Knotenverteilung ist {OWN}: Über die Dicke verdichten sich die Knoten dort, wo das Temperaturprofil stärker gekrümmt ist (an den Oberflächen), Erwärmung und Pause haben eigene Gitter; über die Breite ist die Schrittweite über dem Schlitz konstant und nimmt dahinter zu: Je weiter eine Spalte vom Schlitzrand (Abstand <M>d_1</M>) und vom Ende der Heizzone (<M>d_2</M>) entfernt ist, desto weniger beeinflusst sie das Ergebnis. Die Knotendichte ist <M>{String.raw`\rho=\exp\!\left(-\frac{d_1^2+d_2^2}{12\,a\,t}\right)`}</M> mit der Temperaturleitfähigkeit <M>a</M> und der Dauer <M>t</M> von Erwärmung und Pause.</>,
                        <><b>Zeitschema</b> — implizites BDF2-Verfahren (Backward Differentiation Formula, Rückwärtsdifferenzenformel zweiter Ordnung) mit variabler Schrittweite, formuliert für die Enthalpie <Cite k="hairer" />. Erster Schritt einer Phase und Schritte nach Sprüngen der Randbedingungen — implizites Euler-Verfahren. BDF2 wird bei einem Verhältnis benachbarter Schritte <M>{String.raw`\omega<1+\sqrt2`}</M> angewandt — der Grenze der Nullstabilität von BDF2 auf variablem Gitter <Cite k="grigorieff" />.</>,
                        <><b>Nichtlinearität</b> (Strahlung <M>T^4</M>, Wärmekapazität im Glasübergang) — Picard-Iterationen (Fixpunktiteration: Koeffizienten werden mit der letzten Näherung neu berechnet) in jedem Schritt <Cite k="patankar" />. Die Iterationen laufen, solange ihr Restfehler (abgeschätzt aus der Konvergenzgeschwindigkeit) größer als 1 % der Toleranz des Zeitschritts ist: Dann ist er klein gegenüber dem Fehler des Schritts selbst. Die Regel folgt <Cite k="hairer" />, wo für diesen Anteil 1–10 % empfohlen werden.</>,
                        <><b>Lineares Gleichungssystem</b> je Schritt — Bandmatrix, LU-Zerlegung (in eine untere L- und eine obere U-Dreiecksmatrix) <Cite k="press" />. Die Zerlegung wird für die Fehlerabschätzung wiederverwendet.</>,
                        <><b>Zeitschritt</b> wird automatisch nach der Schätzung des lokalen Fehlers gewählt <Cite k="hairer" />: am Phasenbeginn (schnelle Reaktion der Oberfläche) klein, danach wachsend — je Schritt höchstens um den Faktor <M>{String.raw`1+\sqrt2`}</M>.</>,
                        <><b>Zeitpunkt des Zielerreichens</b> wird exakt bestimmt ({OWN}): Überschreitet ein Schritt das Ziel um mehr als dieselbe Schwelle — 1 % der Toleranz des Zeitschritts —, wird er kürzer wiederholt.</>
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Rechengenauigkeit",
        content: (
            <>
                <P first>
                    Der Fehler der numerischen Lösung wird während der Rechnung aus der Lösung selbst abgeschätzt, mit
                    der Methode der Fehlertransportgleichung (Error Transport Equation, ETE) <Cite k="celik" />. Der
                    Fehler <M>{String.raw`e=T_{exact}-T`}</M> gehorcht derselben Wärmeleitungsgleichung wie die
                    Temperatur, mit dem Abbruchfehler des Schemas als Quelle. Die Aufteilung der Quellen in drei Anteile —
                    Gitter über die Dicke (<M>e_x</M>), Gitter über die Breite (<M>e_y</M>) und Zeitschritt (<M>e_t</M>)
                    — und ihre Berechnung aus einer kubischen Rekonstruktion der Lösung sind {OWN}. Der Fehler wird mit
                    derselben Schrittmatrix transportiert — als fehlende oder überschüssige Wärme: Er sammelt sich an und
                    gleicht sich durch Wärmeleitung aus wie die Temperatur selbst.
                </P>
                <P>
                    Der Fehler wird mit Vorzeichen bestimmt und deshalb aus dem Ergebnis herausgerechnet: Zur Temperatur
                    wird <M>{String.raw`e=e_x+e_y+e_t`}</M> addiert, Heizzeit und Biegezonengrenze werden entsprechend
                    verschoben ({OWN}). Übrig bleibt nur die Ungenauigkeit der Abschätzung von <M>e</M> selbst. Sie ist
                    für jeden Anteil eine andere. Diese Ungenauigkeiten hängen nicht zusammen: Sie stammen von verschiedenen
                    Gittern und vom Zeitschritt, jede mit eigenem Vorzeichen. Deshalb werden sie wie unabhängige Abweichungen
                    zusammengesetzt — als Wurzel aus der Summe der Quadrate:
                </P>
                <Formula
                    title="Angezeigter Fehler"
                    tex={FORMULAS.errorBound}
                    source={<>Maß der Gitterkonvergenz <M>R_1</M> — Grid Convergence Index (GCI) <Cite k="roache" />; Zusammensetzung unabhängiger Abweichungen — <Cite k="gum" />; die Anwendung des Maßes auf ein Ergebnis, aus dem der Fehler bereits herausgerechnet ist, und die Größe <M>r_t</M> sind {OWN}.</>}
                >
                    <M>r_x</M>, <M>r_y</M>, <M>r_t</M> — Ungenauigkeit der Abschätzung über die Dicke, über die Breite und
                    in der Zeit; <M>R_k</M> — Ungenauigkeit auf dem Probegitter <M>k</M> (1 — das feinste, jedes weitere hat
                    halb so viele Intervalle); <M>{String.raw`\Delta_k`}</M> — größte Abweichung zwischen den Ergebnissen auf
                    den Gittern <M>k</M> und <M>k+1</M>; <M>p</M> — Ordnung, mit der der Fehler selbst von Gitter zu Gitter
                    abnimmt; <M>{String.raw`e_{t2}`}</M> — zweites Glied des Zeitfehlers,{" "}
                    <M>{String.raw`\widehat{|e_{t2}|}`}</M> — sein größter in der Rechnung erreichter Wert unter
                    Berücksichtigung des Abklingens; <M>{String.raw`e_{Pic}`}</M> — Rest der Picard-Iterationen.
                </Formula>
                <P>
                    Die Ungenauigkeit der Gitteranteile wird nicht vorgegeben, sondern für jede Aufgabe gemessen ({OWN}). Vor
                    der vollständigen Rechnung wird dieselbe Aufgabe auf Probegittern gelöst: über die Dicke auf drei (Rechnung
                    nur über die Dicke, auf der Achse), über die Breite auf zwei, jedes mit doppelt so vielen Intervallen wie
                    das vorige. Aus jedem Ergebnis wird sein eigener Fehler herausgerechnet; wäre er genau bestimmt, würden die
                    Ergebnisse übereinstimmen. So weit sie voneinander abweichen, so ungenau ist die Abschätzung.
                </P>
                <P>
                    Für das Gitter der vollständigen Rechnung wird der Wert zwischen den Probegittern genommen, entsprechend
                    seinem Fehler. Ist es feiner als alle Probegitter, nimmt die Ungenauigkeit wie <M>e^2</M> ab: Der
                    Gitterfehler ist dem Quadrat der Schrittweite proportional, die Ungenauigkeit seiner Abschätzung der
                    vierten Potenz.
                </P>
                <P>
                    Für den Zeitschritt wird die Ungenauigkeit direkt in der vollständigen Rechnung bestimmt ({OWN}). Der
                    Fehler wird in zwei Glieder zerlegt: Das erste folgt aus der dritten zeitlichen Ableitung des
                    Wärmeinhalts, das zweite, eine Größenordnung kleinere, aus der Änderung dieser Ableitung während eines
                    Schritts. Beide werden abgezogen, und das zweite zeigt, wie ungenau das Ergebnis noch ist.
                </P>
                <P>
                    Stellenweise liegt der Fehler selbst zufällig nahe null, obwohl die Rechnung dort nicht genauer ist
                    als daneben: Bei Schwankungen der Heizkörpertemperatur wechselt der Zeitfehler das Vorzeichen, und
                    an der Biegezonengrenze wechselt der Fehler über die Breite das Vorzeichen. Deshalb wird für die Zeit
                    der größte erreichte Wert mit seinem Abklingen verwendet, für die Gitter der größte Fehler über die
                    Plattendicke auf der Achse und für die Zonengrenze der größte zwischen Achse und Grenze.
                </P>
                <P>
                    Der Fehler wird an den Punkten abgeschätzt, an denen das Modell Ergebnisse liefert: auf der Achse und
                    an der Biegezonengrenze, am Ende der Erwärmung und im Moment des Biegens; angezeigt wird der größte.
                </P>
                <P>
                    Die Abschätzung wurde an 756 Rechnungen in allen Genauigkeitsmodi geprüft: Jede wurde mit einer Toleranz von
                    0,003 K wiederholt, also auf wesentlich feineren Gittern und mit feineren Zeitschritten. 336 davon betreffen
                    übliche Bedingungen: zwei Linien, Platten 2–10 mm, Pause 10 s, mit und ohne Schwankungen der
                    Heizkörpertemperatur, verschiedene Abstände und Schlitzbreiten. Der tatsächliche Fehler lag nie über dem
                    angezeigten: Im ungünstigsten Fall erreichte er das 0,94-Fache davon. Die übrigen 420 betreffen
                    Grenzbedingungen: Platten bis 12 mm, ohne Pause und mit 2 s und 60 s Pause, schwache Heizkörper (Erwärmung
                    bis 31 Minuten), halbe und dreifache Wärmeleitfähigkeit. Dort war die Abschätzung in 18 von 420 Rechnungen
                    zu niedrig, am stärksten bei halber Wärmeleitfähigkeit: Der Temperaturfehler betrug 0,23 K bei angezeigten
                    0,12 K (12-mm-Platte), der Fehler der Biegezonengrenze 0,04 mm bei angezeigten 0,01 mm (8-mm-Platte,
                    breiter Schlitz). Die Lösung der
                    Gleichungen selbst wurde mit einer unabhängigen Rechnung nach einem anderen Verfahren verglichen
                    (explizites Schema auf feinem Gitter, 216 Rechnungen).
                </P>
                <P>
                    Der Genauigkeitsmodus besteht aus zwei Zahlen, die für alle Heizziele gleich sind: dem größten
                    Temperaturfehler auf der Achse und an der Biegezonengrenze und dem größten Fehler der Heizzeit.{" "}
                    <b>Schnell</b> — 0,15 K und 0,5 s, <b>Optimal</b> — 0,05 K und 0,25 s, <b>Genau</b> — 0,02 K und 0,1 s.
                    Sonst unterscheiden sich die Modi nicht. Die Zeit wird an der Maschine in Schritten von 1 s eingestellt,
                    und schon im Modus Schnell ist der Fehler höchstens ein halber Schritt. Die genaueren Modi dienen dazu,
                    ähnliche Einstellungen zu vergleichen: Der Unterschied zwischen ihnen soll nicht im Rechenfehler
                    untergehen. Ist die Zeit vorgegeben (Ziel <b>Zeit</b>), wird nur die Temperatur begrenzt.
                </P>
                <Formula
                    title="Fehler der Heizzeit und der Zonengrenze"
                    tex={FORMULAS.timeError}
                    source={<>Umrechnung — {OWN}.</>}
                >
                    Ein Fehler <M>e</M> der Zieltemperatur verschiebt die Heizzeit um <M>{String.raw`\Delta t`}</M>,
                    wobei <M>{String.raw`\dot T`}</M> ihre Anstiegsgeschwindigkeit am Ende der Heizung ist. Eine dicke
                    Platte erwärmt sich am Ende langsam, für sie ist die Zeittoleranz strenger; eine dünne erwärmt sich
                    schnell, für sie ist die Temperaturtoleranz strenger. Die Rechnung hält beide ein. Die
                    Biegezonengrenze verschiebt sich um <M>{String.raw`\Delta b`}</M> entsprechend der
                    Temperatursteigung über die Breite; dieser Wert wird zur Orientierung angezeigt.
                </Formula>
                <P>
                    Verschiebt 1 K die Heizzeit um mehr als 10 s (Platte nahe am Gleichgewicht mit den Heizkörpern),
                    wird die Zeittoleranz nicht weiter verschärft, und die Ergebnisse warnen: Die Heizzeit hängt hier
                    stark von kleinen Abweichungen der Heizkörper-, Regler- und Hallentemperatur ab.
                </P>
                <P>
                    Das Modell teilt den zulässigen Fehler selbst so auf die drei Anteile auf, dass die Rechnung am
                    wenigsten aufwendig ist, und wählt dafür die Gitter über Dicke und Breite (durch grobe
                    Proberechnungen) und die Toleranz des Zeitschritts ({OWN}). Der Block Genauigkeit in den Ergebnissen
                    zeigt den Fehler, seinen Anteil an der Toleranz und die Beiträge der Anteile (Zeit, Dicke, Breite).
                </P>
                <P>
                    Das Gitter über die Breite ist nie gröber, als es eine zutreffende Fehlerabschätzung verlangt. Während
                    der Heizzeit <M>{String.raw`t_{heat}`}</M> breitet sich die Wärme seitlich über eine Strecke der
                    Größenordnung <M>{String.raw`\sqrt{\lambda\,t_{heat}/(\rho\,c_p)}`}</M> aus <Cite k="holman" />; die
                    Schrittweite beträgt höchstens ⅔ dieser Strecke ({OWN}). Eine dünne Platte erwärmt sich schnell, die
                    Wärme kommt seitlich nicht weit, und das Gitter muss feiner sein.
                </P>
                <P>
                    Die Proberechnungen über die Breite beginnen mit einem halb so feinen Gitter, und die Intervallzahl wird
                    verdoppelt, bis der Fehler gesetzmäßig abnimmt. Daraus ergibt sich, wie schnell er abnimmt, und das
                    nötige Gitter. Ist es mehr als doppelt so fein wie das feinste Probegitter, wird es mit einer weiteren
                    Proberechnung geprüft ({OWN}). Die Gitter über die Dicke und der Zeitschritt werden mit einer schnellen
                    Rechnung über die Dicke auf der Achse geprüft — auf denselben Gittern und mit derselben Toleranz des Zeitschritts
                    wie in der vollständigen Rechnung — und angepasst, bis sich die Wahl nicht mehr ändert.
                </P>
                <P>
                    Am Ende wird der Fehler anhand der vollständigen Rechnung selbst abgeschätzt. Damit er auf Anhieb innerhalb
                    der Toleranz liegt, bleiben bei der Wahl der Gitter und des Zeitschritts 5 % der Toleranz als Reserve — für
                    die Abweichung der Vorhersage von der vollständigen Rechnung. Liegt der Fehler dennoch über der Toleranz,
                    werden Gitter und Zeitschritt im erforderlichen Verhältnis verfeinert, und die Rechnung wird wiederholt ({OWN}).
                </P>
                <Note title="Was die Abschätzung nicht enthält">
                    Die Abschätzung betrifft die numerische Lösung der Modellgleichungen. Den Unterschied zwischen Modell
                    und realer Maschine (Annahmen, ungenaue Werkstoff- und Wärmeübergangsparameter) erfasst sie nicht —
                    den zeigt nur der Vergleich mit Messungen (Abschnitt 14).
                </Note>
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Reglerphase und Parameteroptimierung",
        content: (
            <>
                <P first>
                    Der Moment, in dem die Platte in den Reglerzyklus gelangt, ist in der Produktion zufällig, bestimmt
                    aber die Spitzentemperatur der Oberfläche. Der eingebaute Optimierer findet den Phasenversatz mit der
                    größten und der kleinsten Spitzentemperatur der Oberfläche; diese beiden Rechnungen begrenzen die
                    mögliche Streuung ({OWN}). Der Versatz wird innerhalb der gemeinsamen Periode der Schwankungen von
                    oberem und unterem Heizkörper durchsucht — des kleinsten gemeinsamen Vielfachen (kgV) ihrer Perioden.
                    Die Suche berücksichtigt, dass sich der Einfluss jedes Heizkörpers mit dessen eigener Periode
                    wiederholt; eine Rechnung in einem Zyklus verbessert daher auch die Vorhersage für die übrigen.
                </P>
                <P>
                    Mit denselben Mitteln wird das Gitter gewählt: geringster Aufwand bei zulässigem Fehler oder
                    geringster Fehler. Der Optimierer ist bayessch: Modell der Zielfunktion ist ein Gauß-Prozess{" "}
                    <Cite k="rasmussen" />, gesucht wird in mehreren Vertrauensbereichen nach dem TuRBO-Verfahren
                    (Trust Region Bayesian Optimization) <Cite k="eriksson" />.
                </P>
            </>
        )
    },
    {
        part: PARTS[4],
        title: "Annahmen und Anwendungsgrenzen",
        content: (
            <>
                <P first>Das Modell beschreibt die Maschine mit Vereinfachungen; das Ergebnis gilt in deren Grenzen:</P>
                <Bullets
                    items={[
                        "die Platte ist für die Strahlung des Heizkörpers undurchlässig: Die Strahlung wird an der Oberfläche absorbiert (Abschnitt 2);",
                        "längs des Heizkörpers ändert sich die Temperatur nicht: Gerechnet wird im Querschnitt, die Plattenränder in Längsrichtung werden nicht berücksichtigt;",
                        "der Querschnitt ist symmetrisch zur Schlitzachse: Oberer und unterer Heizkasten liegen auf einer Achse;",
                        "Dichte und Wärmeleitfähigkeit des Werkstoffs sind konstant, nur die Wärmekapazität hängt von der Temperatur ab;",
                        "die Platte ist während der Erwärmung eben und unbewegt: Durchhang und Kontakt mit Auflagen werden nicht berücksichtigt;",
                        <>die Parameter der Heizkästen — <M>k_h</M>, <M>G</M>, Wandhelligkeit <M>c</M>, Profilerwärmung <M>{String.raw`\beta`}</M>, Wärmeübergangskoeffizienten, Breite des Heißluftübergangs, Umgebungstemperatur — sind effektiv: Die Rechnung ist so genau, wie sie an Messungen abgeglichen sind (Abschnitt 14);</>,
                        "die Genauigkeitsabschätzung (Abschnitt 11) betrifft die numerische Lösung der Modellgleichungen, nicht den Unterschied zwischen Modell und Maschine."
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[4],
        title: "Experimentelle Prüfung und Abgleich",
        content: (
            <>
                <P first>
                    Die effektiven Maschinenparameter (<M>k_h</M>, <M>G</M>, Wandhelligkeit <M>c</M>, Wärmeübergangskoeffizienten,
                    Umgebungstemperatur) werden wie bei Buffel et al. <Cite k={["buffel2017", "buffel2017aip"]} /> durch
                    den Vergleich der Rechnung mit Messungen bestimmt. Dafür wird eine Testplatte mit vier
                    Thermoelementen über die Dicke benötigt. Die Profilerwärmung <M>{String.raw`\beta`}</M> — mit einem
                    Thermoelement an der Außenfläche des Kastens der warmgelaufenen Maschine.
                </P>
            </>
        )
    }
];

export default function HeatingMethodologyPageDe() {
    return (
        <MethodologyPage
            chip="METHODIK"
            overline="Thermobiegetechnik"
            title="Methodik der Wärmeberechnung"
            subtitle="Instationäres zweidimensionales Modell der Erwärmung einer PVC-Platte (Polyvinylchlorid) zwischen Heizkästen mit Rohrheizkörpern und ihrer Abkühlung bis zum Biegen. Wissenschaftliche Grundlage sind die Arbeiten von Buffel et al. (2015, 2017), angepasst an den schmalen Schlitz des Heizkastens."
            abstract={{
                title: "Kurzfassung",
                items: [
                    ["Aufgabe", "Bestimmen, wie lange die Platte in der Maschine erwärmt werden muss, damit die Biegezone über die ganze Dicke Umformtemperatur erreicht, ohne die Oberfläche zu überhitzen."],
                    ["Verfahren", "Physikalisches Wärmeübertragungsmodell: numerische Lösung der Wärmeleitungsgleichung im Plattenquerschnitt mit Strahlung und Konvektion der Heizkästen. Wissenschaftliche Grundlage sind Arbeiten der KU Leuven (Katholieke Universiteit Leuven, Belgien), Buffel et al."],
                    ["Ergebnis", "Heizzeit, Temperatur über Dicke und Breite der Platte im Moment des Biegens, Breite der Biegezone."],
                    ["Genauigkeit", "Der numerische Fehler wird in jeder Rechnung abgeschätzt. Gitter und Zeitschritt werden auf die Toleranzen des Modus ausgelegt: für die Temperatur (0,02–0,15 K) und für die Heizzeit (0,1–0,5 s); ob sie eingehalten sind, zeigt das Ergebnis an."],
                    ["Stand", "Das Modell ist im Programm umgesetzt. Nächster Schritt: Abgleich der Maschinenparameter an Messungen mit einer Testplatte mit Thermoelementen."]
                ]
            }}
            sections={sections}
            referencesTitle="Literatur"
            references={REFERENCES}
            referencesNote="Die Zahlen in eckigen Klammern verweisen auf diese Liste. Die Arbeiten von Buffel et al. sind die wissenschaftliche Grundlage der Beschreibung der Plattenerwärmung; die übrigen Quellen belegen einzelne Formeln und numerische Verfahren. Lösungen mit dem Vermerk „für diese Aufgabe entwickelt“ stammen nicht aus der Literatur."
        />
    );
}
