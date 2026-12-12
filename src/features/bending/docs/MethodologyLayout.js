// Общая вёрстка страниц методики (RU / DE): страница задаётся данными — разделы, итог, литература.
// Тексты — в HeatingMethodologyPage.js и HeatingMethodologyPageDe.js
import React from "react";
import { Box, Chip, Container, List, ListItem, Paper, Stack, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { BlockMath, InlineMath } from "react-katex";
import "katex/dist/katex.min.css";

export const bodySx = { color: "text.secondary", lineHeight: 1.75 };

// Абзац; first — без верхнего отступа
export function P({ children, first = false }) {
    return <Typography sx={{ ...bodySx, mt: first ? 0 : 2 }}>{children}</Typography>;
}

// Формула в строке текста
export const M = ({ children }) => <InlineMath math={children} />;

// Формула с заголовком и пояснением под ней
// source — откуда взята формула (ссылка <Cite> или пометка, что модель своя)
export function Formula({ title, tex, children, source }) {
    return (
        <Paper
            variant="outlined"
            sx={{ my: 2.5, px: { xs: 1.5, sm: 3 }, py: { xs: 2, sm: 2.5 }, overflowX: "auto", borderRadius: 2, bgcolor: "action.hover" }}
        >
            {title && <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>{title}</Typography>}
            <Box sx={{ "& .katex": { fontSize: { xs: "1.05rem", sm: "1.2rem" } } }}>
                <BlockMath math={tex} />
            </Box>
            {children && (
                <Typography variant="caption" component="div" sx={{ mt: 1.5, color: "text.secondary", lineHeight: 1.6 }}>
                    {children}
                </Typography>
            )}
            {source && (
                <Typography variant="caption" component="div" sx={{ mt: 1, color: "text.secondary", lineHeight: 1.6, fontStyle: "italic" }}>
                    {source}
                </Typography>
            )}
        </Paper>
    );
}

// Ссылка на литературу: [n], номер — по порядку в REFERENCES; ведёт к записи в списке
export function Cite({ k, pages }) {
    const keys = Array.isArray(k) ? k : [k];
    return (
        <Box component="span" sx={{ whiteSpace: "nowrap" }}>
            [{keys.map((key, i) => {
                const n = REFERENCES.findIndex((r) => r.key === key) + 1;
                if (n === 0) throw new Error(`Unknown reference: ${key}`);
                return (
                    <React.Fragment key={key}>
                        {i > 0 && ", "}
                        <Box component="a" href={`#ref-${key}`} sx={{ color: "primary.main", textDecoration: "none" }}>{n}</Box>
                    </React.Fragment>
                );
            })}{pages ? `, ${pages}` : ""}]
        </Box>
    );
}

// Маркированный список
export function Bullets({ items }) {
    return (
        <List component="ul" sx={{ mt: 1.5, p: 0 }}>
            {items.map((item, i) => (
                <ListItem
                    key={i}
                    sx={{
                        display: "flex", alignItems: "flex-start", gap: 1.25, py: 0.75, px: 0,
                        borderBottom: "1px solid", borderColor: "divider", "&:last-child": { borderBottom: "none" }
                    }}
                >
                    <Box sx={{ width: 6, height: 6, minWidth: 6, borderRadius: "50%", bgcolor: "primary.main", mt: "0.7em" }} />
                    <Typography component="div" sx={{ ...bodySx, flex: 1 }}>{item}</Typography>
                </ListItem>
            ))}
        </List>
    );
}

// Выделенный блок (допущение, важное замечание)
export function Note({ title, children }) {
    return (
        <Paper variant="outlined" sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, borderRadius: 2, borderLeft: "4px solid", borderLeftColor: "primary.main" }}>
            {title && <Typography sx={{ fontWeight: 700, color: "text.primary", mb: 1 }}>{title}</Typography>}
            <Typography component="div" sx={bodySx}>{children}</Typography>
        </Paper>
    );
}

// Последовательность этапов: прямоугольники со стрелками
export function Steps({ items }) {
    return (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="stretch" sx={{ mt: 2 }}>
            {items.map((item, i) => (
                <React.Fragment key={i}>
                    {i > 0 && (
                        <Box sx={{ alignSelf: "center", color: "text.secondary", transform: { xs: "rotate(90deg)", sm: "none" } }}>→</Box>
                    )}
                    <Paper variant="outlined" sx={{ flex: 1, p: 1.5, borderRadius: 2, textAlign: "center" }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>{item.title}</Typography>
                        {item.detail && <Typography variant="caption" sx={{ color: "text.secondary" }}>{item.detail}</Typography>}
                    </Paper>
                </React.Fragment>
            ))}
        </Stack>
    );
}

// Таблица «обозначение — смысл» под формулами
export function Legend({ items }) {
    return (
        <Box component="dl" sx={{ m: 0, mt: 1, display: "grid", gridTemplateColumns: "max-content 1fr", columnGap: 2, rowGap: 0.75 }}>
            {items.map(([symbol, text]) => (
                <React.Fragment key={symbol}>
                    <Box component="dt" sx={{ color: "text.primary", whiteSpace: "nowrap" }}><M>{symbol}</M></Box>
                    <Typography component="dd" sx={{ ...bodySx, m: 0 }}>{text}</Typography>
                </React.Fragment>
            ))}
        </Box>
    );
}

// Схема поперечного сечения станка (вид вдоль ТЭНа, не в масштабе): лист между двумя коробами —
// алюминиевыми профилями; щель с параллельными губками обращена к листу, ТЭН (трубка туда и обратно)
// стоит у самого выхода. Размеры: проём 2a, утопленность ТЭНа δ, зазор h, зона гибки 2b. Подписи — из labels (язык страницы)
export function CrossSectionFigure({ labels, caption }) {
    const theme = useTheme();
    const ink = theme.palette.text.primary;
    const muted = theme.palette.text.secondary;
    const hot = theme.palette.error.main;
    const accent = theme.palette.primary.main;
    const alu = theme.palette.grey[500];
    const sheetFill = theme.palette.action.selected;
    const FS = 14;
    const font = { fontFamily: theme.typography.fontFamily, fontSize: FS, fill: ink };

    // Геометрия (условные единицы)
    const C = 320;                               // ось симметрии
    const T = 19, H = 32;                        // толщина листа, зазор h
    const A = 16, AI = A - 2, B = 42;            // половина проёма (ось губки и её внутренняя грань), половина ширины короба на рисунке
    const LIP = 16, CH = 29, WALL = 29;          // губки, скосы, стенки
    const TW = 16, TH = 32;                      // ТЭН: овал из двух трубок
    const REC = 8;                               // утопленность ТЭНа от выхода щели δ
    const yTopBox = 60;
    const LT = yTopBox + WALL + CH + LIP;        // губки верхнего короба
    const S0 = LT + H, S1 = S0 + T, SM = (S0 + S1) / 2;
    const LB = S1 + H;                           // губки нижнего короба
    const yBotBox = LB + LIP + CH + WALL;
    const DIM = yBotBox + 14, HEIGHT = DIM + 12;
    const ZONE = 56, HEAT = 96;

    const profile = (lip, down) => {
        const y = (d) => lip + (down ? -d : d);
        return `M${C - A},${lip} L${C - A},${y(LIP)} L${C - B},${y(LIP + CH)} L${C - B},${y(LIP + CH + WALL)} ` +
            `L${C + B},${y(LIP + CH + WALL)} L${C + B},${y(LIP + CH)} L${C + A},${y(LIP)} L${C + A},${lip}`;
    };
    const rays = (lip, sheet, down) => {
        const tip = lip + (down ? -REC : REC);
        return [-1, -0.5, 0, 0.5, 1].map((r) => (
            <line key={`${lip}${r}`} x1={C + r * A * 0.4} y1={tip} x2={C + r * A * 3.2} y2={sheet} stroke={hot} strokeOpacity="0.45" strokeWidth="1.2" />
        ));
    };
    const [heater1, heater2] = labels.heaterBox;
    const heaterLabel = (y) => (
        <text x={C + B + 26} y={y - 3} {...font}>
            <tspan>{heater1}</tspan>
            <tspan x={C + B + 26} dy={FS + 2}>{heater2}</tspan>
        </text>
    );
    const topLeaderY = LT - LIP - CH - WALL / 2, botLeaderY = LB + LIP + CH + WALL / 2;

    return (
        <Box sx={{ my: 2.5 }}>
            <Box component="svg" viewBox={`0 0 640 ${HEIGHT}`} role="img" aria-label={caption} sx={{ width: "100%", maxWidth: 760, display: "block", mx: "auto" }}>
                <defs>
                    <linearGradient id="cs-heat" x1="0" x2="1" y1="0" y2="0">
                        <stop offset="0" stopColor={hot} stopOpacity="0" />
                        <stop offset="0.5" stopColor={hot} stopOpacity="0.6" />
                        <stop offset="1" stopColor={hot} stopOpacity="0" />
                    </linearGradient>
                </defs>
                {/* излучение через щель */}
                {rays(LB, S1, false)}
                {rays(LT, S0, true)}
                {/* лист и нагретая полоса */}
                <rect x="20" y={S0} width="600" height={T} fill={sheetFill} stroke={ink} strokeWidth="1.3" />
                <rect x={C - HEAT} y={S0} width={2 * HEAT} height={T} fill="url(#cs-heat)" />
                {/* короба и ТЭНы */}
                <g fill="none" stroke={alu} strokeWidth="4" strokeLinejoin="round">
                    <path d={profile(LB, false)} />
                    <path d={profile(LT, true)} />
                </g>
                <rect x={C - TW / 2} y={LB + REC} width={TW} height={TH} rx={TW / 2} fill={hot} />
                <rect x={C - TW / 2} y={LT - REC - TH} width={TW} height={TH} rx={TW / 2} fill={hot} />
                {/* ось симметрии */}
                <line x1={C} y1="4" x2={C} y2={HEIGHT - 4} stroke={muted} strokeDasharray="6 4" />
                <text x={C + 6} y={yTopBox - 34} {...font} fill={muted}>{labels.axis}</text>
                {/* проём 2a: от нижних концов губок, по внутренним граням */}
                <g stroke={ink} strokeWidth="0.8" strokeDasharray="3 2">
                    <line x1={C - AI} y1={LB + LIP} x2={C - AI} y2={DIM + 6} />
                    <line x1={C + AI} y1={LB + LIP} x2={C + AI} y2={DIM + 6} />
                </g>
                <g stroke={ink} strokeWidth="1.1" fill="none">
                    <line x1={C - AI} y1={DIM} x2={C + AI} y2={DIM} />
                    <path d={`M${C - AI + 6},${DIM - 3} L${C - AI},${DIM} L${C - AI + 6},${DIM + 3}`} />
                    <path d={`M${C + AI - 6},${DIM - 3} L${C + AI},${DIM} L${C + AI - 6},${DIM + 3}`} />
                </g>
                <text x={C - A - 8} y={DIM + 5} {...font} textAnchor="end">{labels.slot}</text>
                {/* зазор h */}
                <g stroke={ink}>
                    <line x1={C + A + 4} y1={LB} x2={C + B + 26} y2={LB} />
                    <line x1={C + B + 20} y1={S1} x2={C + B + 20} y2={LB} />
                    <line x1={C + B + 14} y1={S1} x2={C + B + 26} y2={S1} />
                </g>
                <text x={C + B + 30} y={(S1 + LB) / 2 + 5} {...font}>h</text>
                {/* утопленность ТЭНа δ (на верхнем коробе): стрелки снаружи — размер мал */}
                <g stroke={ink} strokeWidth="0.8" strokeDasharray="3 2">
                    <line x1={C - A - 3} y1={LT} x2={C - B - 20} y2={LT} />
                    <line x1={C - TW / 2 - 2} y1={LT - REC} x2={C - B - 20} y2={LT - REC} />
                </g>
                <g stroke={ink} strokeWidth="1.1" fill="none">
                    <line x1={C - B - 14} y1={LT - REC - 12} x2={C - B - 14} y2={LT + 12} />
                    <path d={`M${C - B - 17},${LT - REC - 5} L${C - B - 14},${LT - REC} L${C - B - 11},${LT - REC - 5}`} />
                    <path d={`M${C - B - 17},${LT + 5} L${C - B - 14},${LT} L${C - B - 11},${LT + 5}`} />
                </g>
                <text x={C - B - 22} y={LT - REC / 2 + 5} {...font} textAnchor="end">δ</text>
                {/* зона гибки 2b */}
                <g stroke={accent} strokeWidth="1.8">
                    <line x1={C - ZONE} y1={SM} x2={C + ZONE} y2={SM} />
                    <line x1={C - ZONE} y1={SM - 6} x2={C - ZONE} y2={SM + 6} />
                    <line x1={C + ZONE} y1={SM - 6} x2={C + ZONE} y2={SM + 6} />
                </g>
                <line x1={C + ZONE} y1={SM - 6} x2={C + HEAT + 4} y2={S0 - 12} stroke={accent} strokeWidth="1" />
                <text x={C + HEAT + 8} y={S0 - 7} {...font} fill={accent}>{labels.bendZone}</text>
                {/* подписи */}
                <text x="28" y={S0 - 7} {...font}>{labels.sheet}</text>
                <text x={C - A * 3.2 - 6} y={(LT + S0) / 2 + 5} {...font} fill={hot} textAnchor="end">{labels.radiation}</text>
                <g stroke={ink} strokeWidth="0.9">
                    <line x1={C + B} y1={topLeaderY} x2={C + B + 22} y2={topLeaderY} />
                    <line x1={C + B} y1={botLeaderY} x2={C + B + 22} y2={botLeaderY} />
                </g>
                {heaterLabel(topLeaderY)}
                {heaterLabel(botLeaderY)}
                {/* направления осей */}
                <g stroke={ink} strokeWidth="1.3" fill="none">
                    <line x1="540" y1={S0} x2="580" y2={S0} />
                    <path d={`M574,${S0 - 4} L580,${S0} L574,${S0 + 4}`} />
                    <line x1="540" y1={S0} x2="540" y2={S0 + 40} />
                    <path d={`M536,${S0 + 34} L540,${S0 + 40} L544,${S0 + 34}`} />
                </g>
                <text x="584" y={S0 - 6} {...font}>y</text>
                <text x="546" y={S0 + 44} {...font}>x</text>
            </Box>
            {caption && (
                <Typography variant="caption" component="p" sx={{ mt: 1, textAlign: "center", color: "text.secondary" }}>
                    {caption}
                </Typography>
            )}
        </Box>
    );
}

// Страница: шапка, краткое содержание, разделы по частям, итог, литература.
// У раздела может быть part — заголовок части, выводится перед первым разделом части
export function MethodologyPage({ chip, overline, title, subtitle, abstract, sections, summaryTitle, summary, referencesTitle, references, referencesNote }) {
    return (
        <Container maxWidth="lg" sx={{ py: { xs: 3, md: 6 } }}>
            <Stack spacing={4}>
                <Box>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Chip label={chip} size="small" color="primary" />
                        <Typography variant="overline" color="text.secondary">{overline}</Typography>
                    </Stack>
                    <Typography variant="h3" component="h1" sx={{ mt: 1.5, fontWeight: 700, fontSize: { xs: "2rem", md: "2.75rem" } }}>
                        {title}
                    </Typography>
                    <Typography variant="h6" color="text.secondary" sx={{ mt: 1.5, maxWidth: 950, lineHeight: 1.5, fontWeight: 400 }}>
                        {subtitle}
                    </Typography>
                </Box>

                {abstract && (
                    <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 3, borderLeft: "6px solid", borderLeftColor: "primary.main" }}>
                        <Typography variant="h5" component="h2" sx={{ fontWeight: 700, mb: 1.5 }}>{abstract.title}</Typography>
                        <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "11rem 1fr" }, columnGap: 3, rowGap: { xs: 0.25, sm: 1.25 } }}>
                            {abstract.items.map(([term, text]) => (
                                <React.Fragment key={term}>
                                    <Typography component="dt" sx={{ fontWeight: 700, color: "text.primary", mt: { xs: 1, sm: 0 } }}>{term}</Typography>
                                    <Typography component="dd" sx={{ ...bodySx, m: 0 }}>{text}</Typography>
                                </React.Fragment>
                            ))}
                        </Box>
                    </Paper>
                )}

                <Stack spacing={3}>
                    {sections.map((section, i) => (
                        <React.Fragment key={section.title}>
                            {section.part && section.part !== sections[i - 1]?.part && (
                                <Typography variant="overline" component="h2" sx={{ pt: i ? 2 : 0, fontSize: "0.85rem", fontWeight: 700, letterSpacing: "0.08em", color: "primary.main", borderBottom: "2px solid", borderColor: "primary.main" }}>
                                    {section.part}
                                </Typography>
                            )}
                            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3, md: 4 }, borderRadius: 3 }}>
                                <Stack spacing={2}>
                                    <Stack direction="row" spacing={1.5} alignItems="center">
                                        <Chip label={i + 1} color="primary" size="small" />
                                        <Typography variant="h5" component="h3" sx={{ fontWeight: 700, fontSize: { xs: "1.25rem", sm: "1.5rem" } }}>
                                            {section.title}
                                        </Typography>
                                    </Stack>
                                    <Box>{section.content}</Box>
                                </Stack>
                            </Paper>
                        </React.Fragment>
                    ))}
                </Stack>

                {summary && (
                    <Paper sx={{ p: { xs: 2.5, sm: 4 }, borderRadius: 3, bgcolor: "primary.main", color: "primary.contrastText" }}>
                        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1.5 }}>{summaryTitle}</Typography>
                        <Typography component="div" sx={{ lineHeight: 1.75 }}>{summary}</Typography>
                    </Paper>
                )}

                <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 3 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{referencesTitle}</Typography>
                    <Box component="ol" sx={{ m: 0, pl: 3 }}>
                        {references.map((ref) => (
                            <Typography key={ref.key} id={`ref-${ref.key}`} component="li" sx={{ ...bodySx, py: 0.75, scrollMarginTop: 80 }}>
                                {ref.authors} ({ref.year}). <i>{ref.title}</i>. {ref.source}
                                {ref.url && (
                                    <>
                                        {" "}
                                        <Box component="a" href={ref.url} target="_blank" rel="noopener noreferrer" sx={{ color: "primary.main" }}>
                                            {ref.urlLabel || ref.url}
                                        </Box>
                                    </>
                                )}
                                {ref.doi && (
                                    <>
                                        {" "}DOI:{" "}
                                        <Box component="a" href={`https://doi.org/${ref.doi}`} target="_blank" rel="noopener noreferrer" sx={{ color: "primary.main" }}>
                                            {ref.doi}
                                        </Box>
                                    </>
                                )}
                            </Typography>
                        ))}
                    </Box>
                    {referencesNote && (
                        <Typography variant="caption" component="p" sx={{ mt: 2, color: "text.secondary", lineHeight: 1.6 }}>
                            {referencesNote}
                        </Typography>
                    )}
                </Paper>
            </Stack>
        </Container>
    );
}

// Литература — одна на обе страницы; порядок = номера [n] (по первому упоминанию в тексте).
// Все DOI сверены с Crossref
export const REFERENCES = [
    {
        key: "buffel2015",
        authors: "Buffel, B.; Amerijckx, M.; Hamblok, M.; Van Mieghem, B.; Desplentere, F.; Van Bael, A.",
        year: 2015,
        title: "Experimental and Computational Analysis of the Heating Step during Thermoforming of Thermoplastics",
        source: "Key Engineering Materials 651–653, 1003–1008. Trans Tech Publications.",
        doi: "10.4028/www.scientific.net/KEM.651-653.1003"
    },
    {
        key: "buffel2017",
        authors: "Buffel, B.; Van Mieghem, B.; Van Bael, A.; Desplentere, F.",
        year: 2017,
        title: "A Combined Experimental and Modelling Approach towards an Optimized Heating Strategy in Thermoforming of Thermoplastics Sheets",
        source: "International Polymer Processing 32(3), 378–386. Hanser.",
        doi: "10.3139/217.3370"
    },
    {
        key: "holman",
        authors: "Holman, J. P.",
        year: 2010,
        title: "Heat Transfer",
        source: "10th ed. McGraw-Hill. ISBN 978-0-07-352936-3."
    },
    {
        key: "wunderlich",
        authors: "Wunderlich, B.",
        year: 2005,
        title: "Thermal Analysis of Polymeric Materials",
        source: "Springer.",
        doi: "10.1007/b137476"
    },
    {
        key: "voller",
        authors: "Voller, V. R.; Swaminathan, C. R.; Thomas, B. G.",
        year: 1990,
        title: "Fixed grid techniques for phase change problems: A review",
        source: "International Journal for Numerical Methods in Engineering 30(4), 875–898.",
        doi: "10.1002/nme.1620300419"
    },
    {
        key: "modest",
        authors: "Modest, M. F.",
        year: 2013,
        title: "Radiative Heat Transfer",
        source: "3rd ed. Academic Press (Elsevier).",
        doi: "10.1016/C2010-0-65874-3"
    },
    {
        key: "press",
        authors: "Press, W. H.; Teukolsky, S. A.; Vetterling, W. T.; Flannery, B. P.",
        year: 2007,
        title: "Numerical Recipes: The Art of Scientific Computing",
        source: "3rd ed. Cambridge University Press. ISBN 978-0-521-88068-8."
    },
    {
        key: "patankar",
        authors: "Patankar, S. V.",
        year: 1980,
        title: "Numerical Heat Transfer and Fluid Flow",
        source: "Hemisphere; reprint CRC Press, 2018.",
        doi: "10.1201/9781482234213"
    },
    {
        key: "hairer",
        authors: "Hairer, E.; Wanner, G.",
        year: 1996,
        title: "Solving Ordinary Differential Equations II: Stiff and Differential-Algebraic Problems",
        source: "2nd ed. Springer Series in Computational Mathematics 14. Springer.",
        doi: "10.1007/978-3-642-05221-7"
    },
    {
        key: "grigorieff",
        authors: "Grigorieff, R. D.",
        year: 1983,
        title: "Stability of multistep-methods on variable grids",
        source: "Numerische Mathematik 42(3), 359–377.",
        doi: "10.1007/BF01389580"
    },
    {
        key: "celik",
        authors: "Celik, I.; Hu, G.",
        year: 2004,
        title: "Single Grid Error Estimation Using Error Transport Equation",
        source: "Journal of Fluids Engineering 126(5), 778–790.",
        doi: "10.1115/1.1792254"
    },
    {
        key: "rasmussen",
        authors: "Rasmussen, C. E.; Williams, C. K. I.",
        year: 2006,
        title: "Gaussian Processes for Machine Learning",
        source: "MIT Press.",
        doi: "10.7551/mitpress/3206.001.0001"
    },
    {
        key: "eriksson",
        authors: "Eriksson, D.; Pearce, M.; Gardner, J. R.; Turner, R.; Poloczek, M.",
        year: 2019,
        title: "Scalable Global Optimization via Local Bayesian Optimization",
        source: "Advances in Neural Information Processing Systems 32 (NeurIPS 2019).",
        url: "https://arxiv.org/abs/1910.01739",
        urlLabel: "arXiv:1910.01739"
    },
    {
        key: "buffel2017aip",
        authors: "Buffel, B.; Van Mieghem, B.; Van Bael, A.; Desplentere, F.",
        year: 2017,
        title: "Optimization of the IR-heating phase in thermoforming of thermoplastic sheets: Characterization and modelling",
        source: "AIP Conference Proceedings 1914, 020001.",
        doi: "10.1063/1.5016687"
    }
];
