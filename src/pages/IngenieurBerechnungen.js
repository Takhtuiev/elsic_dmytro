// Измеренные температуры ТЭНов обеих линий (записи логгера). Цвет — нагреватель: верхний — синий,
// нижний — зелёный; вертикальные линии и полосы того же цвета — экстремумы и размах его колебаний
import React from "react";
import { useTranslation } from "react-i18next";
import { Box, Container, Paper, Typography, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import SvgLineChart from "../shared/charts/SvgLineChart";
import {
    chartDataCH1, chartDataCH2, chartDataCH3, chartDataCH4,
    chartDataCH5, chartDataCH6, chartDataCH7, chartDataCH8
} from "../features/bending/data/machineChartData";
import { formatDate } from "../shared/i18n/format";

const LINE_1 = {
    top: { times: [64, 168, 289, 390, 528], range: [230, 300] },
    bottom: { times: [30, 146, 277, 413, 542], range: [270, 345] }
};
const LINE_2 = {
    top: { times: [46, 93, 129, 177, 213, 260], range: [253, 273] },
    bottom: { times: [35, 63, 93, 116, 142, 222, 253, 276], range: [275, 288] }
};

// marks — экстремумы и размах (только у записи, по которой они определены)
// graphs: heater — нагреватель, name — подпись у курсора, faint — второстепенная кривая
const chartsFor = (t) => [
    {
        key: "line1", title: t("heaters.lineDate", { n: 1, date: formatDate("2025-10-27T12:00") }),
        note: t("heaters.noteCompare"),
        marks: LINE_1,
        graphs: [
            { heater: "top", name: t("heaters.lineTop", { n: 1 }), points: chartDataCH1, lineWidth: 2 },
            { heater: "bottom", name: t("heaters.lineBottom", { n: 1 }), points: chartDataCH2, lineWidth: 2 },
            { heater: "top", name: t("heaters.lineTop", { n: 2 }), points: chartDataCH3, lineWidth: 0.7, faint: true },
            { heater: "bottom", name: t("heaters.lineBottom", { n: 2 }), points: chartDataCH4, lineWidth: 0.7, faint: true }
        ]
    },
    {
        key: "ends", title: t("heaters.lineDate", { n: 1, date: formatDate("2025-10-28T12:00") }),
        note: t("heaters.noteEnds"),
        graphs: [
            { heater: "top", name: t("heaters.topStart"), points: chartDataCH7, lineWidth: 1.5 },
            { heater: "top", name: t("heaters.topEnd"), points: chartDataCH8, lineWidth: 1, faint: true },
            { heater: "bottom", name: t("heaters.bottomStart"), points: chartDataCH5, lineWidth: 1.5 },
            { heater: "bottom", name: t("heaters.bottomEnd"), points: chartDataCH6, lineWidth: 1, faint: true }
        ]
    },
    {
        key: "line2", title: t("home.line", { n: 2 }),
        marks: LINE_2,
        graphs: [
            { heater: "top", name: t("heaters.topShort"), points: chartDataCH3, lineWidth: 2 },
            { heater: "bottom", name: t("heaters.bottomShort"), points: chartDataCH4, lineWidth: 2 }
        ]
    }
];

const HEATERS = [{ key: "top", label: "heaters.top" }, { key: "bottom", label: "heaters.bottom" }];

const buildChart = ({ marks, graphs }, colors) => ({
    showPoints: true,
    showLabels: true,
    axes: {
        x: { unit: "s", lines: !marks ? [] : HEATERS.flatMap(({ key }) => marks[key].times.map((value) => ({ value, color: alpha(colors[key], 0.8) }))) },
        y: { unit: "°C", ranges: !marks ? [] : HEATERS.map(({ key }) => ({ from: marks[key].range[1], to: marks[key].range[0], color: colors[key] })) }
    },
    graphs: graphs.map(({ heater, name, points, lineWidth, faint }, index) => ({
        index, name, points, lineWidth, showMarker: true, color: faint ? alpha(colors[heater], 0.6) : colors[heater]
    }))
});

export default function IngenieurBerechnungen() {
    const { t } = useTranslation();
    const theme = useTheme();
    const colors = { top: theme.palette.primary.main, bottom: theme.palette.success.main };

    return (
        <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary" }}>
            <Box sx={{ bgcolor: "background.paper", borderBottom: "1px solid", borderColor: "divider" }}>
                <Container maxWidth="lg">
                    <Box sx={{ py: { xs: 3.5, md: 4.5 } }}>
                        <Typography sx={{ color: "primary.main", fontSize: 12, fontWeight: 800, letterSpacing: 2, mb: 1 }}>
                            ELSIC_Dmytro
                        </Typography>
                        <Typography component="h1" sx={{ fontSize: { xs: "1.7rem", md: "2.7rem" }, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-.03em", mb: 1, overflowWrap: "anywhere" }}>
                            {t("home.heatTitle")}
                        </Typography>
                        <Typography color="text.secondary" sx={{ maxWidth: 650, lineHeight: 1.6 }}>
                            {t("heaters.intro")}
                        </Typography>
                    </Box>
                </Container>
            </Box>

            <Container maxWidth="lg">
                <Box sx={{ py: { xs: 3, md: 4 }, display: "flex", flexDirection: "column", gap: 2 }}>
                    <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 3, rowGap: 0.5 }}>
                        {HEATERS.map(({ key, label }) => (
                            <Box key={key} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                <Box sx={{ width: 18, height: 3, borderRadius: 1, bgcolor: colors[key] }} />
                                <Typography variant="body2" color="text.secondary">{t(label)}</Typography>
                            </Box>
                        ))}
                    </Box>
                    {chartsFor(t).map((c) => (
                        <Paper key={c.key} variant="outlined" sx={{ p: { xs: 1.5, md: 2.5 }, borderRadius: 2 }}>
                            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1.5, mb: 1.5 }}>
                                <Typography component="h2" sx={{ fontSize: "1.1rem", fontWeight: 700 }}>{c.title}</Typography>
                                {c.note && <Typography variant="body2" color="text.secondary">{c.note}</Typography>}
                            </Box>
                            <SvgLineChart chart={buildChart(c, colors)} maxHeight={400} />
                        </Paper>
                    ))}
                    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                        {t("heaters.outages")}
                    </Typography>
                </Box>
            </Container>
        </Box>
    );
}
