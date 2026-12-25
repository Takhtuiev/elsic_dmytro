// Methodik der Wärmeberechnung (DE). Übersetzung von HeatingMethodologyPage.js — beide Seiten
// beschreiben das Modell aus simulation/heating2DModel.js und werden gemeinsam aktualisiert.
// Regel: jede übernommene Methode und Formel mit Literaturverweis [n]; eigene Lösungen als für diese
// Aufgabe entwickelt gekennzeichnet; Abkürzungen bei der ersten Verwendung ausgeschrieben
import React from "react";
import { Bullets, Cite, CrossSectionFigure, Formula, Legend, M, MethodologyPage, Note, P, REFERENCES, Steps } from "./MethodologyLayout";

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
                    (in der Maschinenbibliothek 10 mm) und nah an der Platte, Einstrahlung und Heißluft ändern sich über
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
                    Dahinter liegen Plattenspalten, die von Anfang an eindimensional, nur über die Dicke, gerechnet
                    werden: ihre eigene Erwärmung durch die Kästen ohne seitliche Wärme. Weicht die äußerste Spalte des
                    2D-Gebiets merklich von ihrem 1D-Zwilling ab (die seitliche Wärme hat den Rand erreicht), wird die
                    nächste Spalte mit der Temperatur aus ihrer 1D-Historie hinzugefügt. Grenze des Gebiets: 150 mm ab
                    der Achse.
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
                    tex={String.raw`\rho\,c_p(T)\,\frac{\partial T}{\partial t}=\frac{\partial}{\partial x}\!\left(\lambda\,\frac{\partial T}{\partial x}\right)+\frac{\partial}{\partial y}\!\left(\lambda\,\frac{\partial T}{\partial y}\right)`}
                    source={<>Quelle: Wärmeleitungsgleichung (Fourier-Gesetz) im zweidimensionalen Fall ohne innere Wärmequellen <Cite k="holman" />.</>}
                >
                    Dichte <M>\rho</M> und Wärmeleitfähigkeit <M>\lambda</M> sind Konstanten aus der
                    Werkstoffbibliothek; die spezifische Wärmekapazität hängt von der Temperatur ab.
                </Formula>
                <P>
                    Beim Glasübergang steigt die Wärmekapazität eines amorphen Polymers, auch von PVC, sprunghaft{" "}
                    <Cite k="wunderlich" />. Der Sprung wird durch den Faktor <M>k_g</M> (tgSpecificHeatJumpFactor) und
                    die Übergangsbreite <M>w</M> um die Glasübergangstemperatur <M>T_g</M> beschrieben: unterhalb{" "}
                    <M>{String.raw`c_p=c_{p0}`}</M>, oberhalb <M>{String.raw`k_g\,c_{p0}`}</M>, dazwischen linear
                    (linearer Übergang — {OWN}). Zweckmäßig über die Überschussenthalpie:
                </P>
                <Formula
                    title="Wärmekapazität im Glasübergang"
                    tex={String.raw`H_{ex}(T)=\begin{cases}0, & T\le T_1\\[2pt] \dfrac{\Delta c_p}{2w}\,(T-T_1)^2, & T_1<T<T_2\\[6pt] \Delta c_p\,(T-T_g), & T\ge T_2\end{cases}\qquad \bar c_p=c_{p0}+\frac{H_{ex}(T^{\,n+1})-H_{ex}(T^{\,n})}{T^{\,n+1}-T^{\,n}}`}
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
                    Zusammenhang wird durch den Faktor <M>k_h</M> (heaterTemperatureFactor) beschrieben. Ein
                    Zweipunktregler oder PID-Regler (Proportional-Integral-Differential-Regler) erzeugt periodische
                    Schwankungen der Heizkörpertemperatur. Deren Modell ist {OWN}: Die Schwankungen werden durch
                    Amplitude, Periode, Phase und Form beschrieben, die aus einer Temperaturaufzeichnung an der Maschine
                    bestimmt werden.
                </P>
                <Formula
                    title="Heizkörpertemperatur über der Zeit"
                    tex={String.raw`T_h(t)=T_a+k_h\,(T_{reg}-T_a)+A\,\frac{\arcsin\!\big(s\,\sin(2\pi\,(t+\varphi)/P)\big)}{\arcsin s}`}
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
                    tex={String.raw`q(y)=G\,\varepsilon_{eff}\,\sigma\,\big(F_h+c\,F_w\big)\big(T_h^4-T^4\big)+\varepsilon_{p,eff}\,\sigma\,F_p\big(T_p^4-T^4\big)+\varepsilon_s\,\sigma\,\big(1-F_h-F_w-F_p\big)\big(T_{sur}^4-T^4\big)+H(y)\,\big(T_{air}(y)-T\big)`}
                    source={<>Quelle: Strahlungsaustausch grauer Körper nach dem Stefan-Boltzmann-Gesetz mit Einstrahlzahlen und konvektiver Wärmeübergang nach dem Newtonschen Abkühlungsgesetz <Cite k="holman" />. Faktor <M>G</M>, Wandhelligkeit <M>c</M> und Aufteilung der Halbkugel in Heizkörper, Wände, Profil und Umgebung — {OWN}.</>}
                />
                <Legend
                    items={[
                        [String.raw`\sigma`, "Stefan-Boltzmann-Konstante;"],
                        [String.raw`F_h,\,F_w,\,F_p`, "Anteile der Halbkugel eines Plattenpunkts (abhängig von y), die der Heizkörper, die durch den Schlitz sichtbaren Kastenwände und die Außenflächen des Profils einnehmen; der Rest ist Umgebung;"],
                        [String.raw`c`, "Helligkeit der Wände im Schlitz relativ zum Heizkörper, 0 bis 1 (Wall brightness);"],
                        [String.raw`T_p`, "Temperatur der Außenflächen des Profils;"],
                        [String.raw`\varepsilon_{eff},\,\varepsilon_{p,eff}`, "effektive Emissionsgrade der Paare „Heizkörper — Platte“ und „Profil — Platte“ (graue Flächen);"],
                        [String.raw`G`, "Strahlungsfaktor (radiationGain): Korrektur für Ungenauigkeit von Temperatur und Emissionsgrad des Heizkörpers und Verluste; effektiver Parameter, aus Messungen bestimmt;"],
                        [String.raw`T_{sur}`, "Temperatur der umgebenden Flächen — Wände, Maschinengestell (Ambient radiation);"],
                        [String.raw`H(y),\,T_{air}(y)`, "Wärmeübergangskoeffizient und Lufttemperatur an der Oberfläche."]
                    ]}
                />
                <Formula
                    title="Geometrie des Heizkastens und Strahlungsanteile"
                    tex={String.raw`F_j(y)=\tfrac12\sum_{k:\;j_k=j}\big(\sin\varphi_{k+1}-\sin\varphi_k\big),\qquad j\in\{h,\,w,\,p\},\qquad \varepsilon_{eff}=\Big(\tfrac1{\varepsilon_h}+\tfrac1{\varepsilon_s}-1\Big)^{-1},\quad \varepsilon_{p,eff}=\Big(\tfrac1{\varepsilon_p}+\tfrac1{\varepsilon_s}-1\Big)^{-1}`}
                    source={<>Quelle: Methode der gekreuzten Fäden nach Hottel für zweidimensionale Geometrie mit abschattenden Flächen — der von einem unendlich schmalen Streifen sichtbare Anteil der Halbkugel ist <M>{String.raw`\tfrac12\Delta\sin\varphi`}</M> über das Winkelintervall <Cite k="modest" />; <M>{String.raw`\varepsilon_{eff}`}</M> — Austausch zwischen zwei grauen Flächen <Cite k="holman" />. Durchlauf der Intervalle nach Ereignissen — {OWN}.</>}
                >
                    Der Heizkasten wird in der Bibliothek der Kastenprofile (Box profiles) durch seinen Querschnitt
                    beschrieben. Die Wand ist ein Polygonzug des halben Querschnitts (Wall contour, Punkte{" "}
                    <M>(y,\,x)</M>: <M>y</M> — quer von der Schlitzachse, <M>x</M> — von den Lippenenden nach oben in den
                    Kasten), die zweite Hälfte ist gespiegelt. Der Heizkörper ist ein Oval auf der Schlitzachse: Breite und
                    Höhe, Unterkante in der Höhe Offset über den Lippenenden; die Enden sind Halbkreise. Die Platte liegt
                    im Abstand <M>h</M> von den Lippenenden (Distance to sheet, Maschinenparameter).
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
                    tex={String.raw`T_p=T_{air}+\beta\,\big(\bar T_h-T_{air}\big)`}
                    source={<>{OWN}: lineare Kopplung der Profilerwärmung an die Erwärmung des Heizkörpers im eingeschwungenen Zustand; der Koeffizient <M>{String.raw`\beta`}</M> wird mit einer Messung bestimmt.</>}
                >
                    Das Profil ist massiv und erwärmt sich über Dutzende Minuten, daher glättet es die Schwankungen des
                    Reglers: <M>{String.raw`\bar T_h`}</M> ist die mittlere Heizkörpertemperatur über den Zyklus. Die
                    Erwärmung des Profils über die Luft ist proportional zur Erwärmung des Heizkörpers; der Anteil{" "}
                    <M>{String.raw`\beta`}</M> (Profile heating) hängt von der Bauart des Kastens ab, nicht vom Betrieb,
                    und wird mit einem Thermoelement an der Außenfläche der warmgelaufenen Maschine bestimmt. Ohne Angabe
                    hat das Profil Lufttemperatur: Es wirkt trotzdem auf die Platte, indem es deren Strahlung reflektiert
                    (<M>{String.raw`\varepsilon_p`}</M> von Aluminium ist klein). Bei den ersten Teilen nach dem Einschalten
                    ist das Profil noch kalt — für sie überschätzt die Rechnung die Wärmezufuhr der Außenflächen etwas.
                </Formula>
                <Formula
                    title="Obergrenze des Faktors G"
                    tex={String.raw`G\ \le\ \frac{\varepsilon_s}{\varepsilon_{eff}}\,\min_y\frac{F_h(y)+F_w(y)}{F_h(y)+c\,F_w(y)}`}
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
                    tex={String.raw`w(y)=\begin{cases}1, & y\le a\\[2pt] \tfrac12\big(1+\cos\frac{\pi\,(y-a)}{c\,h}\big), & a<y<a+c\,h\\[4pt] 0, & y\ge a+c\,h\end{cases}\qquad \begin{aligned}H&=w\,h_b+(1-w)\,h_a\\ T_{air}&=w\,T_h+(1-w)\,T_a\end{aligned}`}
                    source={<>Modell der Heißluftzone — {OWN}; die Parameter <M>h_b</M>, <M>h_a</M>, <M>c</M> sind effektiv und werden aus Messungen bestimmt.</>}
                >
                    Unter dem Schlitz — Heißluft des Kastens mit dem Koeffizienten <M>h_b</M>, entfernt — Hallenluft mit{" "}
                    <M>h_a</M>; der Übergang ist stetig, seine Breite proportional zum Abstand{" "}
                    (<M>c</M> — convectionTransitionFactor). Das Übergangsende <M>a+c\,h</M> ist die Grenze der Heizzone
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
                    tex={String.raw`q=h_p\,\big(T_a-T\big)+\varepsilon_s\,\sigma\,\big(T_{sur}^4-T^4\big)`}
                    source={<>Quelle: Konvektion nach dem Newtonschen Abkühlungsgesetz und Abstrahlung einer grauen Oberfläche an die Umgebung <Cite k="holman" />.</>}
                >
                    <M>h_p</M> — Wärmeübergangskoeffizient beim Transport (Berechnungseinstellungen: Pause before
                    bending → Air convection).
                </Formula>
                <P>
                    In der Pause kühlt die Oberfläche ab, während sich die Temperatur über die Dicke ausgleicht: Wärme
                    fließt aus der heißen Mitte zu den Oberflächen. Deshalb wird die Biegezone aus dem Feld im Moment des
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
                <P first>Das Heizziel wird in den Berechnungseinstellungen gewählt:</P>
                <Bullets
                    items={[
                        <><b>Mean at bending</b> (Standard) — im Moment des Biegens (nach der Pause) liegt das Temperaturprofil über die Dicke so nah wie möglich an der vorgegebenen Temperatur, standardmäßig an der Mitte des Umformbereichs des Werkstoffs: Die mittlere Temperatur über die Dicke auf der Achse ist gleich dieser Temperatur. Die Heizzeit wird mit Rechnungen auf groben Gittern gesucht, danach folgt eine vollständige Rechnung. Die verbleibende Abweichung — meist Bruchteile einer Sekunde Heizzeit — wird durch Verschieben des Heizendes beseitigt: Die Temperaturen werden mit der Rate umgerechnet, mit der sie von der Heizzeit abhängen. Ist die Verschiebung dafür zu groß, wird die vollständige Rechnung wiederholt. Liegt ein Teil der Dicke außerhalb des Bereichs, erscheint eine Warnung ({OWN});</>,
                        <><b>Min. temperature</b> — der kälteste Punkt über die Dicke auf der Schlitzachse erreicht das Ziel. Das Minimum wird am stetigen Profil bestimmt — Scheitel der Parabel durch den kältesten Knoten und seine Nachbarn, nicht nur an den Knoten ({OWN});</>,
                        <><b>Surface</b> — die heißere Oberfläche auf der Achse erreicht das Ziel;</>,
                        <><b>Time</b> — die Erwärmung dauert die vorgegebene Zeit.</>
                    ]}
                />
                <Formula
                    title="Kriterium der minimalen Temperatur"
                    tex={String.raw`\min_{x}\,T\big(x,\,0,\,t_{heat}\big)=T_{target},\qquad T_{target}^{\,default}=\tfrac12\big(T_{f,min}+T_{f,max}\big)`}
                    source={<>Kriterium und Standardziel (Mitte des Umformbereichs) — {OWN}.</>}
                />
                <P>
                    Überschreitet die Temperatur an irgendeinem Punkt die Zersetzungstemperatur des Werkstoffs, wird das
                    Ergebnis mit einer Warnung versehen. Mit der Option Stop at maximum temperature endet die Rechnung im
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
                    hinterlässt Spannungen. Deshalb wird für jeden Querschnitt über die Breite die kälteste Schicht über
                    die Dicke im Moment des Biegens herangezogen:
                </P>
                <Formula
                    title="Halbe Breite der Biegezone"
                    tex={String.raw`b=\max\Big\{\,y:\ \min_{x}\,T\big(x,\,y,\,t_{bend}\big)\ \ge\ T_{f,min}\Big\}`}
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
                        <><b>Ortsdiskretisierung</b> — konservatives Kontrollvolumen-Schema auf ungleichmäßigen Gittern über Dicke und Breite <Cite k="patankar" />. Die Knotenverteilung ist {OWN}: Über die Dicke verdichten sich die Knoten dort, wo das Temperaturprofil stärker gekrümmt ist (an den Oberflächen), Erwärmung und Pause haben eigene Gitter; über die Breite liegen die Knoten am Schlitzrand dichter.</>,
                        <><b>Zeitschema</b> — implizites BDF2-Verfahren (Backward Differentiation Formula, Rückwärtsdifferenzenformel zweiter Ordnung) mit variabler Schrittweite, formuliert für die Enthalpie <Cite k="hairer" />. Erster Schritt einer Phase und Schritte nach Sprüngen der Randbedingungen — implizites Euler-Verfahren. BDF2 wird bei einem Verhältnis benachbarter Schritte <M>{String.raw`\omega<1+\sqrt2`}</M> angewandt — der Grenze der Nullstabilität von BDF2 auf variablem Gitter <Cite k="grigorieff" />.</>,
                        <><b>Nichtlinearität</b> (Strahlung <M>T^4</M>, Wärmekapazität im Glasübergang) — Picard-Iterationen (Fixpunktiteration: Koeffizienten werden mit der letzten Näherung neu berechnet) in jedem Schritt <Cite k="patankar" />. Die Iterationen laufen, solange ihr Restfehler (abgeschätzt aus der Konvergenzgeschwindigkeit) größer als 1 % der Toleranz des Zeitschritts ist: Dann ist er klein gegenüber dem Fehler des Schritts selbst. Die Regel folgt <Cite k="hairer" />, wo für diesen Anteil 1–10 % empfohlen werden.</>,
                        <><b>Lineares Gleichungssystem</b> je Schritt — Bandmatrix, LU-Zerlegung (in eine untere L- und eine obere U-Dreiecksmatrix) <Cite k="press" />. Die Zerlegung wird für die Fehlerabschätzung wiederverwendet.</>,
                        <><b>Zeitschritt</b> wird automatisch nach der Schätzung des lokalen Fehlers gewählt <Cite k="hairer" />: am Phasenbeginn (schnelle Reaktion der Oberfläche) klein, danach wachsend.</>,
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
                    für jeden Anteil eine andere, und der angezeigte Fehler ist ihre Summe:
                </P>
                <Formula
                    title="Obere Fehlerschranke"
                    tex={String.raw`\begin{aligned}e_{max}&=r_x+r_y+r_t+e_{Pic}\\[4pt] r_x&=|e_x|\,\big(0{,}05+0{,}2\,|e_x|\big)\\ r_y&=|e_y|\,\big(0{,}05+c_y\,|e_y|\big)\\ r_t&=0{,}1\,A_t^{\,3/2}\end{aligned}`}
                    source={<>Form der Terme — die nächsten Glieder der Fehlerentwicklung eines Verfahrens zweiter Ordnung; die Koeffizienten (für Temperaturen in Kelvin) sind {OWN}: aus dem Vergleich mit Rechnungen auf feinen Gittern und mit feinen Zeitschritten, mit Reserve.</>}
                >
                    <M>r_x</M>, <M>r_y</M>, <M>r_t</M> — Ungenauigkeit der Abschätzung über die Dicke, über die Breite und
                    in der Zeit; <M>c_y</M> — 3 auf der Achse und 5 an der Biegezonengrenze; <M>A_t</M> — Summe der Beträge
                    der Fehler der einzelnen Zeitschritte, bis zu diesem Moment transportiert;{" "}
                    <M>{String.raw`e_{Pic}`}</M> — Rest der Picard-Iterationen.
                </Formula>
                <P>
                    Der Gitterfehler ist dem Quadrat der Schrittweite proportional, die Ungenauigkeit seiner Abschätzung
                    der vierten Potenz, also <M>e^2</M>; weitere 5 % von <M>e</M> sind eine Reserve für die allgemeine
                    Ungenauigkeit. Über die Breite ist der Koeffizient größer: Am Schlitzrand ändert sich die Temperatur
                    auf einer Strecke von der Größenordnung der Schrittweite, und die Biegezonengrenze liegt nahe an
                    diesem Rand. Der Zeitfehler ist dem Quadrat des Zeitschritts proportional, die Ungenauigkeit seiner
                    Abschätzung der dritten Potenz, also dem Fehler hoch 3/2.
                </P>
                <P>
                    Stellenweise liegt der Fehler selbst zufällig nahe null, obwohl die Rechnung dort nicht genauer ist
                    als daneben: Bei Schwankungen der Heizkörpertemperatur heben sich die Fehler der Zeitschritte auf, und
                    an der Biegezonengrenze wechselt der Fehler über die Breite das Vorzeichen. Deshalb wird für die Zeit
                    die Summe der Beträge <M>A_t</M> verwendet und für die Zonengrenze der größte Betrag{" "}
                    <M>|e_y|</M> zwischen Achse und Grenze.
                </P>
                <P>
                    Die Schranke wird an den Punkten gebildet, an denen das Modell Ergebnisse liefert: auf der Achse und
                    an der Biegezonengrenze, am Ende der Erwärmung und im Moment des Biegens; angezeigt wird die größte.
                </P>
                <P>
                    Die Abschätzung wurde auf zwei Wegen geprüft. 216 Rechnungen wurden mit einer unabhängigen Rechnung
                    nach einem anderen Verfahren verglichen (explizites Schema auf feinem Gitter), weitere 252 wurden auf
                    dreifach feineren Gittern und mit feineren Zeitschritten wiederholt: zwei Linien, Platten 2–10 mm, alle
                    Genauigkeitsmodi, mit und ohne Schwankungen der Heizkörpertemperatur. Der tatsächliche Fehler lag nie
                    über dem angezeigten: Im ungünstigsten Fall erreichte er das 0,97-Fache davon.
                </P>
                <P>
                    Der Genauigkeitsmodus begrenzt diesen Fehler. Für die Ziele <b>Mean at bending</b> und <b>Time</b>{" "}
                    legt er den größten Temperaturfehler auf der Achse und an der Biegezonengrenze fest:{" "}
                    <b>Fast</b> — 0,5 K, <b>Optimal</b> — 0,15 K, <b>Accurate</b> — 0,075 K.
                </P>
                <P>
                    Für die Ziele <b>Min. temperature</b> und <b>Surface</b> gelten Toleranzen in den Einheiten des
                    Ergebnisses — für die Heizzeit und die Lage der Biegezonengrenze: <b>Fast</b> — 1 s und 0,2 mm, <b>Optimal</b> — 0,5 s und 0,1 mm,{" "}
                    <b>Accurate</b> — 0,25 s und 0,05 mm. Die Heizzeit wird an der Maschine in Schritten von 1 s
                    eingestellt — genauer als ein halber Schritt muss nicht gerechnet werden. Die Toleranzen werden in
                    einen zulässigen Temperaturfehler am jeweiligen Punkt umgerechnet ({OWN}):
                </P>
                <Formula
                    title="Toleranzen in Kelvin"
                    tex={String.raw`|e|_{crit}\le \Delta t\cdot \dot T_{crit},\qquad |e|_{zone}\le \max\!\Big(\Delta b\cdot\Big|\frac{\partial T}{\partial y}\Big|_{zone},\ \Delta T\Big)`}
                    source={<>Umrechnung der Toleranzen — {OWN}.</>}
                >
                    Die Erwärmung endet, wenn der kälteste Punkt des Querschnitts auf der Achse das Ziel erreicht; ein
                    Fehler <M>e</M> dort verschiebt diesen Moment um <M>{String.raw`e/\dot T`}</M>, wobei{" "}
                    <M>{String.raw`\dot T`}</M> seine Erwärmungsgeschwindigkeit in diesem Moment ist. Die Biegezonengrenze
                    verschiebt sich um den Fehler geteilt durch die Temperatursteigung über die Breite. Bei einer gerade
                    erst entstandenen Zone ist diese Steigung fast null, und Hundertstel Millimeter entsprechen
                    Hundertstel Kelvin — genauer, als die Temperatur selbst bekannt ist. Deshalb ist die Toleranz an der
                    Grenze nie strenger als die Temperaturtoleranz <M>{String.raw`\Delta T`}</M> desselben Modus
                    (0,5 / 0,15 / 0,075 K). Die übrigen Punkte beeinflussen das Ergebnis nicht und werden nicht begrenzt.
                </Formula>
                <P>
                    Bei langsamer Erwärmung (Platte nahe am Gleichgewicht mit den Heizkörpern) ist{" "}
                    <M>{String.raw`\dot T`}</M> klein, und 0,5 s entsprechen Hundertstel Kelvin — Größenordnungen
                    weniger als die Unsicherheit der Modellparameter. Deshalb ist die Zeittoleranz der größere Wert aus
                    der vorgegebenen und einem Anteil der Heizzeit (0,4 / 0,2 / 0,1 % je nach Modus). Verschiebt 1 K die
                    Heizzeit um mehr als 10 s, warnen die Ergebnisse: Die Heizzeit hängt hier stark von kleinen
                    Abweichungen der Heizkörper-, Regler- und Hallentemperatur ab.
                </P>
                <P>
                    Das Modell teilt den zulässigen Fehler selbst so auf die drei Anteile auf, dass die Rechnung am
                    wenigsten aufwendig ist, und wählt dafür die Gitter über Dicke und Breite (durch grobe
                    Proberechnungen) und die Toleranz des Zeitschritts ({OWN}). Der Block Accuracy in den Ergebnissen
                    zeigt den Fehler in den Einheiten der Toleranz, seinen Anteil an der Toleranz und die Beiträge der
                    Anteile (time step, thickness, width).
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
                    verdoppelt, bis der Fehler gesetzmäßig abnimmt; aus dem letzten Paar ergibt sich, wie schnell er
                    abnimmt, und das nötige Gitter. Liegt das nötige Gitter zwischen zwei geprüften, wird sein Fehler
                    daraus interpoliert; liegt es außerhalb, wird es mit einer weiteren Proberechnung geprüft, bis
                    die Wahl mit einem geprüften Gitter übereinstimmt ({OWN}). So stützt sich das endgültige Gitter
                    immer auf Rechnungen und nicht auf eine weite Extrapolation.
                </P>
                <P>
                    Am Ende wird der Fehler anhand der vollständigen Rechnung selbst abgeschätzt. Liegt er dennoch über
                    der Toleranz, werden Gitter und Zeitschritt im erforderlichen Verhältnis verfeinert, und die Rechnung
                    wird wiederholt ({OWN}).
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
                    ["Genauigkeit", "Der numerische Fehler wird in jeder Rechnung abgeschätzt. Gitter und Zeitschritt werden auf die Toleranz des Modus ausgelegt: je nach Heizziel auf den Temperaturfehler (0,075–0,5 K) oder auf Heizzeit (0,25–1 s) und Biegezonengrenze (0,05–0,2 mm); ob sie eingehalten ist, zeigt das Ergebnis an."],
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
