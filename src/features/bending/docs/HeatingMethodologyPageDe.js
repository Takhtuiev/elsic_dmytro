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
                    labels={{ axis: "Symmetrieachse, y = 0", slot: "Schlitz 2a", bendZone: "Biegezone 2b", heaterBox: ["Heizkasten (Alu-Profil)", "mit Rohrheizkörper"], sheet: "Platte", radiation: "Strahlung" }}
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
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Wärmeübergang in der Heizzone",
        content: (
            <>
                <P first>
                    An Ober- und Unterseite der Platte setzt sich der Wärmestrom aus drei Teilen zusammen: Strahlung des
                    Heizkörpers durch den Schlitz, Abstrahlung der Platte an die Umgebung und Konvektion. Jeder Kasten
                    hat eigene Parameter (beim unteren werden nicht angegebene vom oberen übernommen).
                </P>
                <Formula
                    title="Wärmestrom in die Oberfläche"
                    tex={String.raw`q(y)=G\,\varepsilon_{eff}\,\sigma\,F(y)\,\big(T_h^4-T^4\big)+\varepsilon_s\,\sigma\,\big(1-F_k(y)\big)\big(T_{sur}^4-T^4\big)+H(y)\,\big(T_{air}(y)-T\big)`}
                    source={<>Quelle: Strahlungsaustausch grauer Körper nach dem Stefan-Boltzmann-Gesetz mit Einstrahlzahl und konvektiver Wärmeübergang nach dem Newtonschen Abkühlungsgesetz <Cite k="holman" />. Faktor <M>G</M> und Aufteilung der Halbkugel in Heizkörper, Heizkasten und Umgebung — {OWN}.</>}
                />
                <Legend
                    items={[
                        [String.raw`\sigma`, "Stefan-Boltzmann-Konstante;"],
                        [String.raw`F_h(y)`, "Einstrahlzahl eines Plattenpunkts zum Heizkörper, gesehen durch den Schlitz;"],
                        [String.raw`F(y)`, "Austauschfaktor mit dem Heizkasten: Heizkörper und übriger sichtbarer Teil des Kastens mit Helligkeit c;"],
                        [String.raw`F_k(y)`, "vom Heizkasten eingenommener Anteil der Halbkugel; der Rest, 1 − F_k, ist die Umgebung;"],
                        [String.raw`\varepsilon_{eff}`, "effektiver Emissionsgrad des Paares „Heizkörper — Platte“ (graue Flächen);"],
                        [String.raw`G`, "Strahlungsfaktor (radiationGain): Korrektur für Ungenauigkeit von Temperatur und Emissionsgrad des Heizkörpers und Verluste; effektiver Parameter, bestimmt aus Messungen;"],
                        [String.raw`T_{sur}`, "Temperatur der umgebenden Flächen — Wände, Maschinengestell, Kästen (Ambient radiation);"],
                        [String.raw`H(y),\,T_{air}(y)`, "Wärmeübergangskoeffizient und Lufttemperatur an der Oberfläche."]
                    ]}
                />
                <Formula
                    title="Strahlung des Heizkörpers durch den Schlitz"
                    tex={String.raw`\begin{gathered}F_h(y)=\tfrac12\big(\sin\varphi_2-\sin\varphi_1\big),\qquad \varphi_1=\max\!\Big(\min_k\psi_k^-,\ \operatorname{arctg}\tfrac{-a-y}{h}\Big),\quad \varphi_2=\min\!\Big(\max_k\psi_k^+,\ \operatorname{arctg}\tfrac{a-y}{h}\Big)\\[6pt] \psi_k^\pm=\operatorname{arctg}\tfrac{-y}{z_k}\pm\arcsin\tfrac{r}{\sqrt{y^2+z_k^2}},\qquad z_1=h+\delta+r,\quad z_2=h+\delta+3r\end{gathered}`}
                    source={<>Quelle: Methode der gekreuzten Fäden nach Hottel für zweidimensionale Geometrie mit abschattenden Flächen: Anteil der Halbkugel, unter dem die Silhouette des Körpers erscheint, begrenzt durch die Schlitzkanten <Cite k="modest" />.</>}
                >
                    Der Rohrheizkörper — Rohr hin und zurück — ist im Querschnitt ein Oval aus zwei Kreisen mit Radius{" "}
                    <M>r</M> (Rohrdurchmesser — Heater tube diameter) auf der Schlitzachse; das plattennähere Rohr liegt
                    um <M>\delta</M> hinter dem Schlitzausgang (Heater recess). <M>{String.raw`\psi_k^\pm`}</M> —
                    Tangenten vom Plattenpunkt an Rohr <M>k</M>, ihre Extremwerte bilden die Silhouette des Ovals; die
                    Kanten des Schlitzausgangs (<M>{String.raw`\pm a`}</M> in der Höhe <M>h</M>) beschneiden sie. Unter
                    schrägem Winkel verdecken die Lippen die Seite des Ovals: Die Einstrahlung fällt mit dem Abstand von
                    der Achse langsamer ab als bei einem ebenen Streifen, reicht aber nicht weit. Ist kein Heizkörper
                    angegeben, gilt der ganze Schlitz als ebener Strahler der Breite <M>2a</M>.
                </Formula>
                <Formula
                    title="Heizkasten und Umgebung"
                    tex={String.raw`F(y)=F_h(y)+c\,\big(F_k(y)-F_h(y)\big),\qquad F_k(y)=\frac12\left[\frac{y+a}{\sqrt{h^2+(y+a)^2}}-\frac{y-a}{\sqrt{h^2+(y-a)^2}}\right],\qquad \varepsilon_{eff}=\left(\frac1{\varepsilon_h}+\frac1{\varepsilon_s}-1\right)^{-1}`}
                    source={<>Quelle: <M>F_k(y)</M> — Methode der gekreuzten Fäden nach Hottel für den Schlitz (Streifen der Breite 2a), gesehen von einem unendlich schmalen Streifen <Cite k="modest" />; <M>{String.raw`\varepsilon_{eff}`}</M> — Austausch zwischen zwei parallelen grauen Flächen <Cite k="holman" />. Helligkeit des Kastens <M>c</M> — {OWN}.</>}
                >
                    Außer dem Heizkörper sieht die Platte durch den Schlitz die Kastenwände — in den Spalten zwischen
                    Heizkörper und Lippen. <M>{String.raw`F_k`}</M> — vom Schlitzausgang (Streifen der Breite{" "}
                    <M>2a</M> in der Höhe <M>h</M>) eingenommener Anteil der Halbkugel; die Außenflächen des Profils
                    werden nicht berücksichtigt, ihre Temperatur ist unbekannt. Die Wände strahlen schwächer als der Heizkörper: Zur Platte gelangen die von den Wänden
                    reflektierte Heizkörperstrahlung und die Eigenstrahlung des erwärmten Aluminiums. Das beschreibt die
                    Helligkeit <M>c</M> von 0 bis 1 (Box wall brightness): Bei <M>c=0</M> tauscht der Kasten nichts mit
                    der Platte aus — das Aluminium reflektiert deren Strahlung zurück, bei <M>c=1</M> strahlt der Kasten
                    wie der Heizkörper. Die Profiltemperatur wird dafür nicht benötigt; <M>c</M> wird aus Messungen
                    bestimmt. Alles jenseits des Schlitzes{" "}
                    (<M>{String.raw`1-F_k`}</M>) ist Umgebung: dorthin strahlt die Platte selbst ab.
                </Formula>
                <Formula
                    title="Obergrenze des Faktors G"
                    tex={String.raw`G\ \le\ \frac{\varepsilon_s}{\varepsilon_{eff}}\,\min_y\frac{F_k(y)}{F(y)}`}
                    source={<>Folgt aus dem Stefan-Boltzmann-Gesetz: Der Heizkasten kann nicht mehr abstrahlen als ein schwarzer Körper mit Heizkörpertemperatur, der den ganzen Kasten einnimmt <Cite k="holman" />. Prüfung in der Rechnung — {OWN}.</>}
                >
                    <M>G</M> kann etwas größer als 1 sein, aber nicht größer als diese Grenze. Ohne Kastenhelligkeit{" "}
                    (<M>c=0</M>) liegt sie für Schlitz 10 mm, Abstand 8 mm und Rohrheizkörper Ø6 mm, 2 mm
                    zurückgesetzt, bei etwa 1,6; mit wachsendem <M>c</M> nähert sie sich{" "}
                    <M>{String.raw`\varepsilon_s/\varepsilon_{eff}\approx1{,}1`}</M>. Ist <M>G</M> größer, gibt die
                    Rechnung eine Warnung aus: Beim Abgleich liegt der Fehler dann in einem anderen Parameter —
                    Temperatur oder Emissionsgrad des Heizkörpers oder Kastenhelligkeit.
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
                        <><b>Min. temperature</b> (Standard) — der kälteste Punkt über die Dicke auf der Schlitzachse erreicht das Ziel. Das Minimum wird am stetigen Profil bestimmt — Scheitel der Parabel durch den kältesten Knoten und seine Nachbarn, nicht nur an den Knoten ({OWN});</>,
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
                        <><b>Nichtlinearität</b> (Strahlung <M>T^4</M>, Wärmekapazität im Glasübergang) — Picard-Iterationen (Fixpunktiteration: Koeffizienten werden mit der letzten Näherung neu berechnet) in jedem Schritt <Cite k="patankar" />. Das Abbruchkriterium ist {OWN}: Die Iterationen laufen, solange der geschätzte Restfehler größer als 0,001 K ist.</>,
                        <><b>Lineares Gleichungssystem</b> je Schritt — Bandmatrix, LU-Zerlegung (in eine untere L- und eine obere U-Dreiecksmatrix) <Cite k="press" />. Die Zerlegung wird für die Fehlerabschätzung wiederverwendet.</>,
                        <><b>Zeitschritt</b> wird automatisch nach der Schätzung des lokalen Fehlers gewählt <Cite k="hairer" />: am Phasenbeginn (schnelle Reaktion der Oberfläche) klein, danach wachsend.</>,
                        <><b>Zeitpunkt des Zielerreichens</b> wird exakt bestimmt ({OWN}): Überschreitet ein Schritt das Ziel um mehr als 0,001 K, wird er kürzer wiederholt.</>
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
                    derselben Schrittmatrix transportiert: Er sammelt sich an und gleicht sich durch Wärmeleitung aus wie
                    die Temperatur selbst.
                </P>
                <Formula
                    title="Obere Fehlerschranke"
                    tex={String.raw`e_{max}=|e_x|+|e_y|+|e_t|+e_{Pic}`}
                    source={<>Summierung der Anteile — {OWN}.</>}
                >
                    Die Schranke wird an den Punkten gebildet, an denen das Modell Ergebnisse liefert: auf der Achse und
                    an der Biegezonengrenze, am Ende der Erwärmung und im Moment des Biegens; angezeigt wird die größte.{" "}
                    <M>{String.raw`e_{Pic}`}</M> — Rest der Picard-Iterationen.
                </Formula>
                <P>
                    Der Genauigkeitsmodus legt den zulässigen Fehler fest: <b>Fast</b> — 0,5 K, <b>Optimal</b> — 0,15 K,{" "}
                    <b>Accurate</b> — 0,075 K. Das Modell teilt ihn selbst so auf die drei Anteile auf, dass die Rechnung
                    am wenigsten aufwendig ist, und wählt dafür die Gitter über Dicke und Breite (durch grobe
                    Proberechnungen) und die Toleranz des Zeitschritts ({OWN}). Der Block Accuracy in den Ergebnissen
                    zeigt die Schranke in Kelvin, ihren Anteil am zulässigen Fehler und die Beiträge der Anteile (time,
                    thickness, width, iterations).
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
                        <>die Parameter der Heizkästen — <M>k_h</M>, <M>G</M>, Kastenhelligkeit <M>c</M>, Wärmeübergangskoeffizienten, Breite des Heißluftübergangs, Umgebungstemperatur — sind effektiv: Die Rechnung ist so genau, wie sie an Messungen abgeglichen sind (Abschnitt 14);</>,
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
                    Die effektiven Maschinenparameter (<M>k_h</M>, <M>G</M>, Kastenhelligkeit <M>c</M>, Wärmeübergangskoeffizienten,
                    Umgebungstemperatur) werden wie bei Buffel et al. <Cite k={["buffel2017", "buffel2017aip"]} /> durch
                    den Vergleich der Rechnung mit Messungen bestimmt. Dafür wird eine Testplatte mit vier
                    Thermoelementen über die Dicke benötigt.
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
                    ["Genauigkeit", "Der numerische Fehler wird in jeder Rechnung abgeschätzt. Gitter und Zeitschritt werden auf den zulässigen Fehler ausgelegt — je nach Modus 0,075 bis 0,5 K; ob die Grenze eingehalten ist, zeigt das Ergebnis an."],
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
