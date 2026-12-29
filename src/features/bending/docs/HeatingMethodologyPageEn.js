// Heating calculation method (EN). The pages De, En, Uk and Ru describe the model in simulation/heating2DModel.js
// and are updated together; the formulas are in formulas.js.
// Rule: every method or formula taken from elsewhere has a reference [n]; own solutions are marked as developed for
// this task; abbreviations are written out at first use
import React from "react";
import { Bullets, Cite, CrossSectionFigure, Formula, Legend, M, MethodologyPage, Note, P, REFERENCES, Steps } from "./MethodologyLayout";
import { FORMULAS } from "./formulas";

const OWN = "developed for this task";

const PARTS = [
    "Part A · Task and scientific basis",
    "Part B · Physical model",
    "Part C · Results",
    "Part D · Numerical solution and accuracy",
    "Part E · Assumptions and validation"
];

const sections = [
    {
        part: PARTS[0],
        title: "What is calculated",
        content: (
            <>
                <P first>
                    The sheet is heated in the machine from both sides: heating boxes with tubular heaters lie above and
                    below it, and the heat leaves each box through a narrow slot. The strip under the slot is heated, and
                    the sheet is then bent along it. The calculation follows the temperature in the cross-section
                    “thickness × width” during heating and during the pause between heating and bending.
                </P>
                <P>The calculation gives:</P>
                <Bullets
                    items={[
                        "the heating time needed to reach the chosen target (or the temperature field after a given time);",
                        "the temperature through the thickness and across the width at the end of heating and at the moment of bending;",
                        "the width of the bending zone — the strip in which the whole thickness is warm enough for forming;",
                        "the temperature difference in the cross-section and the heater temperature over time;",
                        "an estimate of the numerical calculation error in kelvin."
                    ]}
                />
                <P>
                    Input data: the material (thermal properties and characteristic temperatures), the machine (geometry
                    of the heating boxes, parameters of the heaters and the regulator, heat transfer), the sheet thickness
                    and the calculation parameters (heating target, pause, temperatures in the workshop, accuracy).
                </P>
            </>
        )
    },
    {
        part: PARTS[0],
        title: "Scientific basis and adaptation to heating boxes",
        content: (
            <>
                <P first>
                    The method is based on the work of Buffel et al. (KU Leuven), who studied the heating of thermoplastic
                    sheets in thermoforming both experimentally and numerically: Buffel et al. (2015){" "}
                    <Cite k="buffel2015" /> and Buffel et al. (2017) <Cite k="buffel2017" />. They calculate the
                    temperature through the sheet thickness with a finite-difference model; the radiator acts as a
                    boundary condition at the surface, and the heat reaches the inside by conduction. The calculation is
                    compared with measurements.
                </P>
                <P>
                    In those studies the radiators irradiate the sheet evenly over its area, so a one-dimensional (1D)
                    model through the thickness is enough. A bending machine is different: the slot of the box is narrow
                    (10 mm in the machine library) and close to the sheet, radiation and hot air change strongly across
                    the width, and heat flows sideways out of the heated strip. The model is therefore two-dimensional
                    (2D). What is taken from Buffel et al. <Cite k={["buffel2015", "buffel2017"]} /> is the physical
                    approach: a boundary condition at the surface, conduction inside, verification by measurements. The
                    two-dimensional approach, the heater geometry, the boundary conditions and the numerical method are{" "}
                    {OWN}.
                </P>
                <Note title="Assumption about the absorption of radiation">
                    The PVC sheet is treated as opaque: the radiation of the heater is absorbed at the surface, and its
                    penetration into the depth is not modelled — as in the finite-difference model of Buffel et al.
                    (2015) <Cite k="buffel2015" />. The authors compare halogen and ceramic radiators and attribute the
                    deeper effect of the halogen ones to their short-wave radiation. A tubular heater radiates at long
                    wavelengths, like a ceramic one, so for it the assumption is closer to reality. It is a modelling
                    assumption, not a claim that nothing at all is absorbed below the surface.
                </Note>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Calculated region",
        content: (
            <>
                <CrossSectionFigure
                    labels={{ axis: "Symmetry axis, y = 0", slot: "Slot 2a", heaterBox: ["Heating box (aluminium profile)", "with tubular heater"], sheet: "Sheet", radiation: "Radiation" }}
                    caption="Cross-section of the machine, seen along the tubular heater (not to scale): heating boxes with tubular heaters above and below the sheet, radiation through the slot, heated strip and bending zone."
                />
                <P first>
                    The cross-section of the sheet is calculated: <M>x</M> through the thickness (from the top side),{" "}
                    <M>y</M> across the width from the slot axis. Along the heater the sheet is treated as long: a change of
                    temperature in this direction is not considered. The cross-section is symmetric about the slot axis, so
                    one half is calculated; on the axis the symmetry condition{" "}
                    <M>{String.raw`\partial T/\partial y = 0`}</M> applies (no heat flow through the symmetry plane){" "}
                    <Cite k="holman" />.
                </P>
                <P>
                    The width of the region is not fixed in advance but grows during the calculation ({OWN}). The heating
                    zone extends from the axis to the end of the hot-air transition at the slot (see section 6). Beyond it
                    the columns of the sheet are calculated in one dimension, through the thickness only: their own heating
                    by the boxes without lateral heat. When the outermost column of the 2D region differs noticeably from
                    its 1D twin (lateral heat has reached the edge), the region is extended by further columns with the
                    temperature from their 1D history — by the distance that heat travels in one time step. There is no
                    preset width limit: the region grows as long as lateral heat noticeably affects the result.
                </P>
                <P>
                    There is also a one-dimensional mode: only the thickness on the slot axis, without lateral heat flow.
                    It is faster but overestimates the heating of the axis and gives no width of the bending zone.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Heat conduction equation and material properties",
        content: (
            <>
                <Formula
                    title="Transient heat conduction in the cross-section"
                    tex={FORMULAS.conduction}
                    source={<>Source: heat conduction equation (Fourier's law) in two dimensions without internal heat sources <Cite k="holman" />.</>}
                >
                    Density <M>\rho</M> and thermal conductivity <M>\lambda</M> are constants from the material library; the
                    specific heat depends on the temperature.
                </Formula>
                <P>
                    At the glass transition the heat capacity of an amorphous polymer, PVC included, rises in a step{" "}
                    <Cite k="wunderlich" />. The step is described by the factor <M>k_g</M> (material: Heat capacity jump at
                    Tg) and the transition width <M>w</M> around the glass transition temperature <M>T_g</M>: below it{" "}
                    <M>{String.raw`c_p=c_{p0}`}</M>, above it <M>{String.raw`k_g\,c_{p0}`}</M>, linear in between (the
                    linear transition is {OWN}). It is convenient to work with the excess enthalpy:
                </P>
                <Formula
                    title="Heat capacity in the glass transition"
                    tex={FORMULAS.heatCapacity}
                    source={<>Source: step of the heat capacity at the glass transition — <Cite k="wunderlich" />; heat capacity of the step as a difference quotient of the enthalpy (apparent heat capacity method) — <Cite k="voller" />. Shape of the transition — {OWN}.</>}
                >
                    <M>{String.raw`T_{1,2}=T_g\mp w/2`}</M>, <M>{String.raw`\Delta c_p=c_{p0}\,(k_g-1)`}</M>. In a time step
                    the secant <M>{String.raw`\bar c_p`}</M> between the old and the new temperature is used, so the energy
                    of the transition is preserved exactly even if a node passes through the whole transition in one step.
                </Formula>
                <P>The characteristic temperatures of the material are used as follows:</P>
                <Bullets
                    items={[
                        <><M>T_g</M> — glass transition (step of the heat capacity; limit of the bending zone if no minimum forming temperature is given);</>,
                        <><b>minimum and maximum forming temperature</b> — bending range according to the material manufacturer; by default its middle is the heating target;</>,
                        <><b>decomposition temperature</b> — protective limit according to the manufacturer (section 8);</>,
                        <><b>emissivity</b> <M>{String.raw`\varepsilon_s`}</M> of the surface — in the exchange of radiation.</>
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Heater temperature and regulator",
        content: (
            <>
                <P first>
                    The regulator holds the set temperature at its sensor; the heater itself is hotter. The relation is
                    described by the factor <M>k_h</M> (machine: Heater temperature factor). An on–off or PID regulator
                    (proportional–integral–derivative) makes the heater temperature oscillate periodically. The model of
                    this oscillation is {OWN}: it is described by its amplitude, period, phase and shape, which are taken
                    from a temperature recording at the machine.
                </P>
                <Formula
                    title="Heater temperature over time"
                    tex={FORMULAS.heaterTemperature}
                    source={<>Model — {OWN}.</>}
                >
                    <M>T_a</M> — air temperature in the workshop, <M>{String.raw`T_{reg}`}</M> — set point of the regulator,{" "}
                    <M>A</M>, <M>P</M>, <M>\varphi</M> — amplitude, period and phase of the oscillation. Shape <M>s</M>: a
                    sine for <M>{String.raw`s\to 0`}</M>, a triangle for <M>s=1</M> (straight heating and cooling
                    sections). The top and the bottom heater oscillate independently; the common phase offset of the machine
                    determines at which moment of the regulator cycle the sheet arrives.
                </Formula>
                <P>
                    In production this moment is random. The main calculation is therefore made with the mean heater
                    temperature, without oscillation. Its result practically coincides with the average over all phases (on
                    the machine of line 1, for 2–8 mm, within 0.5 s of heating time and 0.4 K of peak temperature), because
                    with an amplitude of a few tens of degrees the nonlinearity of radiation hardly shifts the average.
                </P>
                <P>
                    After that the program goes through the whole regulator cycle in the background, with the oscillation
                    and with the same heating time as in the main calculation (at the machine it is the time that is set).
                    The phases of the extreme cases are searched for with calculations through the thickness only (1D): they
                    are many times cheaper, and the phases of the extremes in the middle of the sheet are almost the same as
                    in 2D (shift 0–1 s). The dependence on the phase is smooth and periodic, because the sheet evens out the
                    oscillation of the heaters. It is reconstructed by a trigonometric polynomial from 16 evenly spaced
                    phases per shortest regulator period, and all extremes are found from it at once. The temperature of the
                    hot surface is reconstructed separately for the top and the bottom side: its maximum has a kink where
                    the other side becomes the hotter one.
                </P>
                <P>
                    A full 2D calculation is then made at each phase found. Each one gives all quantities at once, and at
                    these points it is checked whether 2D reproduces the shape of the 1D curve (2D ≈ a + b·1D within the
                    calculation accuracy). If it does, the phase found is correct; if not, the neighbouring phases are
                    checked and the search continues in the better direction. In 2D the kink of the hot surface is shifted
                    more (the sheet edges act differently on the top and the bottom side); it is refined with the secant
                    method on the temperature difference between the two sides.
                </P>
                <P>
                    If the regulators of the top and the bottom heater have different periods, their common cycle is very
                    long. Each heater is then calculated on its own over its own period, the deviations are added, and the
                    best phases are checked with an accurate calculation through the thickness with both heaters oscillating
                    ({OWN}). A check against a complete scan of the phases in 2D showed a deviation of at most 0.07 K with
                    4–13 heating calculations. The pause is calculated only if the target is the temperature at bending:
                    the other quantities do not depend on it.
                </P>
                <P>
                    The result is the range of the highest temperature of the hot surface during the whole heating (not only
                    at its end: with oscillating heaters the surface can pass through the forbidden zone and cool down again
                    before the end) and the range of the quantity that defines the heating target: the mean temperature at
                    bending, the coldest point through the thickness or the hot surface at the end of heating (for a given
                    time — the coldest point). It shows how far the sheet can deviate from the target, from the most
                    favourable to the least favourable phase. If the surface exceeds the decomposition temperature of the
                    material at an unfavourable phase, a warning appears. All charts can be recalculated for the phase of
                    each extreme case.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Heat transfer in the heating zone",
        content: (
            <>
                <P first>
                    On the top and the bottom side of the sheet the heat flux is made up of the radiation of the heater and
                    of the box walls through the slot, the exchange of radiation with the outer faces of the profile and
                    with the surroundings, and convection. Each heater has its own box profile and its own parameters
                    (values not given for the bottom one are taken from the top one).
                </P>
                <Formula
                    title="Heat flux into the surface"
                    tex={FORMULAS.surfaceFlux}
                    source={<>Source: exchange of radiation between grey bodies by the Stefan–Boltzmann law with view factors, and convective heat transfer by Newton's law of cooling <Cite k="holman" />. The factor <M>G</M>, the wall brightness <M>c</M> and the division of the hemisphere into heater, walls, profile and surroundings — {OWN}.</>}
                />
                <Legend
                    items={[
                        [String.raw`\sigma`, "Stefan–Boltzmann constant;"],
                        [String.raw`F_h,\,F_w,\,F_p`, "shares of the hemisphere of a point on the sheet (depending on y) taken up by the heater, by the box walls seen through the slot and by the outer faces of the profile; the rest is the surroundings;"],
                        [String.raw`c`, "brightness of the walls in the slot relative to the heater, 0 to 1 (box profile: Wall brightness c);"],
                        [String.raw`T_p`, "temperature of the outer faces of the profile;"],
                        [String.raw`\varepsilon_{eff},\,\varepsilon_{p,eff}`, "effective emissivities of the pairs “heater — sheet” and “profile — sheet” (grey surfaces);"],
                        [String.raw`G`, "machine: Radiation gain — correction for inaccurate temperature and emissivity of the heater and for losses; an effective parameter, determined from measurements;"],
                        [String.raw`T_{sur}`, "temperature of the surrounding surfaces — walls, machine frame (simulation parameters: Ambient radiation);"],
                        [String.raw`H(y),\,T_{air}(y)`, "heat transfer coefficient and air temperature at the surface."]
                    ]}
                />
                <Formula
                    title="Geometry of the heating box and radiation shares"
                    tex={FORMULAS.viewFactors}
                    source={<>Source: Hottel's crossed-strings method for two-dimensional geometry with shading surfaces — the share of the hemisphere seen from an infinitely narrow strip is <M>{String.raw`\tfrac12\Delta\sin\varphi`}</M> over the angular interval <Cite k="modest" />; <M>{String.raw`\varepsilon_{eff}`}</M> — exchange between two grey surfaces <Cite k="holman" />. Stepping through the intervals by events — {OWN}.</>}
                >
                    The heating box is described in the box profile library by its cross-section. The wall is a polyline of
                    half the section (Wall contour, points <M>(y,\,x)</M>: <M>y</M> — across from the slot axis, <M>x</M> —
                    from the lip ends up into the box); the other half is mirrored. The heater is an oval on the slot axis:
                    width and height, its lower edge at the height Offset above the lip ends; its ends are semicircles. The
                    sheet lies at the distance <M>h</M> from the lip ends (machine: Distance to sheet). Seen from a point on
                    the sheet, the directions <M>{String.raw`\varphi`}</M> to the normal are divided into intervals by
                    “events”: directions to the corners of the contour and tangents to the heater. Within an interval the
                    ray always meets the same obstacle <M>{String.raw`j_k`}</M> first: the heater, a wall from inside (the
                    ray entered through the slot), an outer face of the profile, or nothing (the surroundings). The sum is
                    therefore exact, without approximating the shape; shading by the lips, by sloping walls and by the
                    heater itself is included automatically. For the earlier arrangement — a flat slot and a heater made of
                    two tubes — the calculation agrees with the analytical formulas to rounding accuracy.
                </Formula>
                <Formula
                    title="Temperature of the outer faces of the profile"
                    tex={FORMULAS.profileTemperature}
                    source={<>Developed for this task: a linear link between the warming of the profile and the warming of the heater in the steady state; the coefficient <M>{String.raw`\beta`}</M> is determined by one measurement.</>}
                >
                    The profile is massive and warms up over tens of minutes, so it evens out the oscillation of the
                    regulator: <M>{String.raw`\bar T_h`}</M> is the mean heater temperature over the cycle. The warming of
                    the profile above the air is proportional to the warming of the heater; the share{" "}
                    <M>{String.raw`\beta`}</M> (box profile: Profile heating β) depends on the design of the box, not on its
                    operation, and is determined with a thermocouple on the outer face of the machine at working
                    temperature. If it is not given, the profile has the temperature of the air: it still affects the sheet
                    by reflecting the sheet's own radiation (<M>{String.raw`\varepsilon_p`}</M> of aluminium is low). For the
                    first parts after switching on, the profile is still cold, and the calculation slightly overestimates
                    the heat supplied by its outer faces.
                </Formula>
                <Formula
                    title="Upper limit of the factor G"
                    tex={FORMULAS.gainLimit}
                    source={<>Follows from the Stefan–Boltzmann law: the slot cannot radiate more than a black body at the heater temperature that fills the whole slot <Cite k="holman" />. The check in the calculation — {OWN}.</>}
                >
                    <M>G</M> can be somewhat greater than 1, but not greater than this limit. Without wall brightness{" "}
                    (<M>c=0</M>) the limit for a slot of 10 mm, a distance of 8 mm and a heater of 6×12 mm set back by 2 mm is
                    about 1.6; as <M>c</M> grows it approaches{" "}
                    <M>{String.raw`\varepsilon_s/\varepsilon_{eff}\approx1.1`}</M>. If <M>G</M> exceeds the limit, the
                    calculation gives a warning: the error in the calibration then lies in another parameter — the
                    temperature or emissivity of the heater, or the wall brightness.
                </Formula>
                <Formula
                    title="Convection: hot air above the slot"
                    tex={FORMULAS.hotAir}
                    source={<>Model of the hot-air zone — {OWN}; the parameters <M>h_b</M>, <M>h_a</M>, <M>c</M> are effective and are determined from measurements.</>}
                >
                    Under the slot there is hot air from the box with the coefficient <M>h_b</M>, further away the air of the
                    workshop with <M>h_a</M>; the transition is smooth and its width is proportional to the distance{" "}
                    (<M>c</M> — machine: Hot-air spread). The end of the transition <M>a+c\,h</M> is the limit of the heating
                    zone across the width.
                </Formula>
                <P>
                    Radiation and hot air change across the width on a scale smaller than the mesh size. The heat supplied to
                    each cell is therefore taken not as the value at the node but as the average over the cell, corrected for
                    the change of temperature within the cell ({OWN}). The average is calculated with four-point
                    Gauss–Legendre quadrature <Cite k="press" />, section by section between the kinks of the functions.
                </P>
            </>
        )
    },
    {
        part: PARTS[1],
        title: "Pause: from heating to bending",
        content: (
            <>
                <Steps
                    items={[
                        { title: "Heating", detail: "to the target or for a given time" },
                        { title: "Pause", detail: "removal, transfer" },
                        { title: "Bending", detail: "temperature field at this moment" }
                    ]}
                />
                <P>
                    After heating the sheet leaves the machine: the heat supply from the heaters ends, and both surfaces give
                    off heat to the air and the surroundings over the whole width:
                </P>
                <Formula
                    title="Heat flux during the pause"
                    tex={FORMULAS.pauseFlux}
                    source={<>Source: convection by Newton's law of cooling and radiation of a grey surface to its surroundings <Cite k="holman" />.</>}
                >
                    <M>h_p</M> — heat transfer coefficient during transfer (simulation parameters: Pause before bending → Air
                    convection).
                </Formula>
                <P>
                    During the pause the surface cools down while the temperature through the thickness evens out: heat flows
                    from the layers that are still hot to the colder ones. The bending zone is therefore determined from the
                    field at the moment of bending, not at the end of heating, and the length of the pause affects the result
                    directly.
                </P>
            </>
        )
    },
    {
        part: PARTS[2],
        title: "End of heating and protection against decomposition",
        content: (
            <>
                <P first>The heating target is chosen in the simulation parameters:</P>
                <Bullets
                    items={[
                        <><b>Mean at bending</b> (default) — at the moment of bending (after the pause) the temperature profile through the thickness is as close as possible to the given temperature, by default the middle of the material's forming range: the mean temperature through the thickness on the axis equals this temperature. The heating time is found with calculations on coarse meshes, followed by one full calculation. The remaining deviation — usually a fraction of a second of heating time — is removed by shifting the end of heating: the temperatures are converted with the rate at which they depend on the heating time. If the shift needed is too large, the full calculation is repeated. If part of the thickness lies outside the range, a warning appears ({OWN});</>,
                        <><b>Min. temperature</b> — the coldest point through the thickness on the slot axis reaches the target. The minimum is taken from the continuous profile — a cubic interpolation through the four nearest nodes, not only from the nodes ({OWN});</>,
                        <><b>Surface</b> — the hotter surface on the axis reaches the target;</>,
                        <><b>Time</b> — heating lasts for the given time.</>
                    ]}
                />
                <Formula
                    title="Minimum temperature criterion"
                    tex={FORMULAS.minCriterion}
                    source={<>Criterion and default target (middle of the forming range) — {OWN}.</>}
                />
                <P>
                    If the temperature exceeds the decomposition temperature of the material at any point, the result carries a
                    warning. With the option “Stop at maximum temperature” the calculation ends at the moment the limit is
                    reached (the time step is adjusted exactly to it). The decomposition temperature is a protective limit, not
                    a heating target.
                </P>
            </>
        )
    },
    {
        part: PARTS[2],
        title: "Bending zone",
        content: (
            <>
                <P first>
                    The sheet can be bent where the whole thickness is no colder than the minimum forming temperature: below
                    it, but above the glass transition, the material is still stiff, and bending leaves stresses. For each
                    section across the width the coldest point through the thickness at the moment of bending is therefore
                    considered, between the mesh nodes as well:
                </P>
                <Formula
                    title="Half-width of the bending zone"
                    tex={FORMULAS.bendZone}
                    source={<>Criterion — {OWN}; <M>{String.raw`T_{f,min}`}</M> — according to the material manufacturer.</>}
                >
                    The width of the zone is <M>2b</M>. If no minimum forming temperature is given, the limit is <M>T_g</M>.
                </Formula>
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Numerical method",
        content: (
            <>
                <Bullets
                    items={[
                        <><b>Discretisation in space</b> — a conservative control-volume scheme on non-uniform meshes through the thickness and across the width <Cite k="patankar" />. The distribution of the nodes is {OWN}: through the thickness they are denser where the temperature profile is more curved (at the surfaces), and heating and pause have their own meshes; across the width the step is constant over the slot and grows beyond it: the farther a column is from the edge of the slot (distance <M>d_1</M>) and from the end of the heating zone (<M>d_2</M>), the less it affects the result. The node density is <M>{String.raw`\rho=\exp\!\left(-\frac{d_1^2+d_2^2}{12\,a\,t}\right)`}</M>, where <M>a</M> is the thermal diffusivity and <M>t</M> the duration of heating and pause.</>,
                        <><b>Time scheme</b> — the implicit BDF2 method (backward differentiation formula of second order) with a variable step, formulated for the enthalpy <Cite k="hairer" />. The first step of a phase and the steps after jumps in the boundary conditions use the implicit Euler method. BDF2 is applied when the ratio of neighbouring steps is <M>{String.raw`\omega<1+\sqrt2`}</M> — the limit of zero-stability of BDF2 on a variable grid <Cite k="grigorieff" />.</>,
                        <><b>Nonlinearity</b> (radiation <M>T^4</M>, heat capacity in the glass transition) — Picard iterations (fixed-point iteration: the coefficients are recalculated with the latest approximation) in every step <Cite k="patankar" />. The iterations continue while their remaining error (estimated from the speed of convergence) is greater than 1% of the tolerance of the time step: it is then small compared with the error of the step itself. The rule follows <Cite k="hairer" />, where 1–10% is recommended for this share.</>,
                        <><b>System of linear equations</b> in each step — a band matrix, LU decomposition (into a lower L and an upper U triangular matrix) <Cite k="press" />. The decomposition is reused for the error estimate.</>,
                        <><b>Time step</b> — chosen automatically from the estimate of the local error <Cite k="hairer" />: small at the start of a phase (fast response of the surface), growing afterwards — by a factor of at most <M>{String.raw`1+\sqrt2`}</M> per step.</>,
                        <><b>The moment at which the target is reached</b> is determined exactly ({OWN}): if a step overshoots the target by more than the same threshold — 1% of the tolerance of the time step — it is repeated with a shorter step.</>
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Calculation accuracy",
        content: (
            <>
                <P first>
                    The error of the numerical solution is estimated during the calculation from the solution itself, with the
                    error transport equation (ETE) method <Cite k="celik" />. The error{" "}
                    <M>{String.raw`e=T_{exact}-T`}</M> obeys the same heat conduction equation as the temperature, with the
                    truncation error of the scheme as its source. The division of the sources into three parts — the mesh
                    through the thickness (<M>e_x</M>), the mesh across the width (<M>e_y</M>) and the time step (<M>e_t</M>)
                    — and their calculation from a cubic reconstruction of the solution are {OWN}. The error is transported
                    with the same step matrix — as missing or excess heat: it accumulates and evens out by conduction like the
                    temperature itself.
                </P>
                <P>
                    The error is determined with its sign and is therefore removed from the result:{" "}
                    <M>{String.raw`e=e_x+e_y+e_t`}</M> is added to the temperature, and the heating time and the limit of the
                    bending zone are shifted accordingly ({OWN}). Only the inaccuracy of the estimate of <M>e</M> itself
                    remains. It is different for each part. These inaccuracies are not related to each other: they come from different meshes and
                    from the time step, each with its own sign. They are therefore combined like independent uncertainties — as the
                    square root of the sum of the squares:
                </P>
                <Formula
                    title="Error shown"
                    tex={FORMULAS.errorBound}
                    source={<>Measure of mesh convergence <M>R_1</M> — Grid Convergence Index (GCI) <Cite k="roache" />; combination of independent uncertainties — <Cite k="gum" />; the application of the measure to a result from which the error has already been removed, and the quantity <M>r_t</M>, are {OWN}.</>}
                >
                    <M>r_x</M>, <M>r_y</M>, <M>r_t</M> — inaccuracy of the estimate through the thickness, across the width and
                    in time; <M>R_k</M> — inaccuracy on trial mesh <M>k</M> (1 — the finest, each following one has half as many
                    intervals); <M>{String.raw`\Delta_k`}</M> — largest difference between the results on meshes <M>k</M> and{" "}
                    <M>k+1</M>; <M>p</M> — order at which the error itself decreases from mesh to mesh;{" "}
                    <M>{String.raw`e_{t2}`}</M> — second term of the time error, <M>{String.raw`\widehat{|e_{t2}|}`}</M> — the
                    largest value it reached during the calculation, allowing for its decay; <M>{String.raw`e_{Pic}`}</M> —
                    remainder of the Picard iterations.
                </Formula>
                <P>
                    The inaccuracy of the mesh terms is not specified in advance but measured for each problem ({OWN}). Before
                    the full calculation the same problem is solved on trial meshes: three through the thickness (a calculation
                    through the thickness only, on the axis) and two across the width, each with twice as many intervals as the
                    previous one. Its own error is removed from each result; if that error were determined exactly, the results
                    would agree. The estimate is as inaccurate as they differ.
                </P>
                <P>
                    For the mesh of the full calculation the value between the trial meshes is taken, according to its error. If
                    it is finer than all the trial meshes, the inaccuracy decreases as <M>e^2</M>: the mesh error is proportional
                    to the square of the mesh size, and the inaccuracy of its estimate to the fourth power.
                </P>
                <P>
                    For the time step the inaccuracy is calculated directly in the full calculation ({OWN}). The error is split
                    into two terms: the first follows from the third time derivative of the heat content, the second, an order of
                    magnitude smaller, from the change of this derivative over one step. Both are subtracted, and the second shows
                    how inaccurate the result still is.
                </P>
                <P>
                    In places the error itself happens to be close to zero although the calculation is no more accurate there
                    than nearby: when the heater temperature oscillates, the time error changes its sign, and at the
                    limit of the bending zone the error across the width changes its sign. For time the largest value
                    reached, allowing for its decay, is therefore used; for the meshes, the largest error through the thickness
                    of the sheet on the axis; and for the limit of the zone, the largest one between the axis and the limit.
                </P>
                <P>
                    The error is estimated at the points where the model gives results: on the axis and at the limit of the
                    bending zone, at the end of heating and at the moment of bending; the largest value is shown.
                </P>
                <P>
                    The estimate was checked on 756 calculations in all accuracy modes: each was repeated with a tolerance of
                    0.003 K, that is, on much finer meshes and with finer time steps. 336 of them cover ordinary conditions: two
                    lines, sheets of 2–10 mm, a pause of 10 s, with and without oscillation of the heater temperature, various
                    distances and slot widths. The actual error was never greater than the one shown: in the least favourable
                    case it reached 0.94 of it. The other 420 cover extreme conditions: sheets up to 12 mm, no pause and pauses of
                    2 s and 60 s, weak heaters (heating up to 31 minutes), half and three times the usual thermal conductivity.
                    There the estimate was too low in 18 calculations out of 420, most of all with half the thermal conductivity:
                    the temperature error was 0.23 K with 0.12 K shown (12 mm sheet), and the error of the zone limit was 0.04 mm
                    with 0.01 mm shown (8 mm sheet, wide slot). The
                    solution of the equations itself was compared with an independent
                    calculation by a different method (an explicit scheme on a fine mesh, 216 calculations).
                </P>
                <P>
                    An accuracy mode consists of two numbers that are the same for all heating targets: the largest temperature
                    error on the axis and at the limit of the bending zone, and the largest error of the heating time.{" "}
                    <b>Fast</b> — 0.15 K and 0.5 s, <b>Optimal</b> — 0.05 K and 0.25 s, <b>Accurate</b> — 0.02 K and 0.1 s. The
                    modes do not differ in anything else. At the machine the time is set in steps of 1 s, and even in Fast mode the
                    error is no more than half a step. The more accurate modes serve to compare similar settings: the difference
                    between them should not be lost in the calculation error. If the time is given (target <b>Time</b>), only the
                    temperature error is limited.
                </P>
                <Formula
                    title="Error of the heating time and of the zone limit"
                    tex={FORMULAS.timeError}
                    source={<>Conversion — {OWN}.</>}
                >
                    An error <M>e</M> of the target temperature shifts the heating time by <M>{String.raw`\Delta t`}</M>, where{" "}
                    <M>{String.raw`\dot T`}</M> is the rate at which it rises at the end of heating. A thick sheet heats up
                    slowly at the end, so for it the time tolerance is the stricter one; a thin sheet heats up fast, so for it
                    the temperature tolerance is stricter. The calculation keeps both. The limit of the bending zone shifts by{" "}
                    <M>{String.raw`\Delta b`}</M> according to the temperature slope across the width; this value is shown for
                    information.
                </Formula>
                <P>
                    If 1 K shifts the heating time by more than 10 s (sheet close to equilibrium with the heaters), the time
                    tolerance is not tightened any further, and the results give a warning: here the heating time depends
                    strongly on small deviations of the heater, regulator and workshop temperatures.
                </P>
                <P>
                    The model divides the permissible error between the three parts itself, so that the calculation takes the
                    least work, and chooses the meshes through the thickness and across the width (with coarse trial
                    calculations) and the tolerance of the time step accordingly ({OWN}). The Accuracy block in the results shows
                    the error, its share of the tolerance and the contributions of the parts (time, thickness, width).
                </P>
                <P>
                    The mesh across the width is never coarser than a correct error estimate requires. During the heating time{" "}
                    <M>{String.raw`t_{heat}`}</M> heat spreads sideways over a distance of the order of{" "}
                    <M>{String.raw`\sqrt{\lambda\,t_{heat}/(\rho\,c_p)}`}</M> <Cite k="holman" />; the mesh size is at most ⅔ of
                    this distance ({OWN}). A thin sheet heats up quickly, the heat does not travel far sideways, and the mesh has
                    to be finer.
                </P>
                <P>
                    The trial calculations across the width start with a mesh half as fine, and the number of intervals is
                    doubled until the error decreases regularly. They show how fast it decreases and which mesh is needed. If the
                    mesh needed is more than twice as fine as the finest trial mesh, it is checked with one more trial calculation
                    ({OWN}). The meshes through the thickness and the time step are checked with a fast calculation through the
                    thickness on the axis — on the same meshes and with the same time step tolerance as in the full
                    calculation — and
                    adjusted until the choice no longer changes.
                </P>
                <P>
                    At the end the error is estimated from the full calculation itself. To keep it within the tolerance at the
                    first attempt, 5% of the tolerance is held in reserve when the meshes and the time step are chosen — for the
                    difference between the forecast and the full calculation. If the error still exceeds the tolerance, the
                    meshes and the time step are refined in the required ratio and the calculation is repeated ({OWN}).
                </P>
                <Note title="What the estimate does not include">
                    The estimate concerns the numerical solution of the model equations. It does not cover the difference between
                    the model and the real machine (assumptions, inaccurate material and heat transfer parameters) — only a
                    comparison with measurements shows that (section 14).
                </Note>
            </>
        )
    },
    {
        part: PARTS[3],
        title: "Regulator phase and parameter optimisation",
        content: (
            <>
                <P first>
                    The moment of the regulator cycle at which the sheet arrives is random in production, yet it determines the
                    peak temperature of the surface. The built-in optimizer finds the phase offset with the highest and the
                    lowest peak temperature of the surface; these two calculations bound the possible spread ({OWN}). The offset
                    is searched within the common period of oscillation of the top and the bottom heater — the least common
                    multiple (LCM) of their periods. The search takes into account that the influence of each heater repeats
                    with its own period, so a calculation in one cycle also improves the prediction for the others.
                </P>
                <P>
                    The mesh is chosen with the same means: the least work for a permissible error, or the smallest error. The
                    optimizer is Bayesian: the objective function is modelled by a Gaussian process <Cite k="rasmussen" />, and
                    the search runs in several trust regions by the TuRBO method (Trust Region Bayesian Optimization){" "}
                    <Cite k="eriksson" />.
                </P>
            </>
        )
    },
    {
        part: PARTS[4],
        title: "Assumptions and limits of application",
        content: (
            <>
                <P first>The model describes the machine with simplifications, and the result is valid within their limits:</P>
                <Bullets
                    items={[
                        "the sheet is opaque to the radiation of the heater: the radiation is absorbed at the surface (section 2);",
                        "the temperature does not change along the heater: the cross-section is calculated, and the edges of the sheet in the longitudinal direction are not considered;",
                        "the cross-section is symmetric about the slot axis: the top and the bottom heating box lie on one axis;",
                        "the density and thermal conductivity of the material are constant; only the heat capacity depends on the temperature;",
                        "the sheet is flat and does not move during heating: sagging and contact with supports are not considered;",
                        <>the parameters of the heating boxes — <M>k_h</M>, <M>G</M>, wall brightness <M>c</M>, profile heating <M>{String.raw`\beta`}</M>, heat transfer coefficients, width of the hot-air transition, ambient temperature — are effective: the calculation is as accurate as their calibration against measurements (section 14);</>,
                        "the accuracy estimate (section 11) concerns the numerical solution of the model equations, not the difference between the model and the machine."
                    ]}
                />
            </>
        )
    },
    {
        part: PARTS[4],
        title: "Experimental verification and calibration",
        content: (
            <>
                <P first>
                    The effective machine parameters (<M>k_h</M>, <M>G</M>, wall brightness <M>c</M>, heat transfer coefficients,
                    ambient temperature) are determined, as in Buffel et al. <Cite k={["buffel2017", "buffel2017aip"]} />, by
                    comparing the calculation with measurements. This requires a test sheet with four thermocouples through the
                    thickness. The profile heating <M>{String.raw`\beta`}</M> is determined with a thermocouple on the outer face
                    of the box when the machine is at working temperature.
                </P>
            </>
        )
    }
];

export default function HeatingMethodologyPageEn() {
    return (
        <MethodologyPage
            chip="METHOD"
            overline="Thermal bending technology"
            title="Heating calculation method"
            subtitle="Transient two-dimensional model of the heating of a PVC (polyvinyl chloride) sheet between heating boxes with tubular heaters and of its cooling before bending. The scientific basis is the work of Buffel et al. (2015, 2017), adapted to the narrow slot of a heating box."
            abstract={{
                title: "In brief",
                items: [
                    ["Task", "To determine how long the sheet must be heated in the machine so that the bending zone reaches forming temperature through its whole thickness without overheating the surface."],
                    ["Method", "Physical model of heat transfer: numerical solution of the heat conduction equation in the cross-section of the sheet, with radiation and convection from the heating boxes. The scientific basis is the work of KU Leuven (Katholieke Universiteit Leuven, Belgium), Buffel et al."],
                    ["Result", "Heating time, temperature through the thickness and across the width of the sheet at the moment of bending, width of the bending zone."],
                    ["Accuracy", "The numerical error is estimated in every calculation. Meshes and time step are chosen for the tolerances of the mode: for the temperature (0.02–0.15 K) and for the heating time (0.1–0.5 s); the results show whether they are met."],
                    ["Status", "The model is implemented in the program. Next step: calibration of the machine parameters against measurements on a test sheet with thermocouples."]
                ]
            }}
            sections={sections}
            referencesTitle="References"
            references={REFERENCES}
            referencesNote="The numbers in square brackets refer to this list. The work of Buffel et al. is the scientific basis for describing the heating of the sheet; the other sources support individual formulas and numerical methods. Solutions marked “developed for this task” are not taken from the literature."
        />
    );
}
