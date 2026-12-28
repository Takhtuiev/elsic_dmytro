import React from "react";
import { useTranslation } from "react-i18next";
import {
    Box,
    Button,
    Chip,
    Container,
    Grid,
    Paper,
    Typography,
    useTheme,
} from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CalculateIcon from "@mui/icons-material/Calculate";
import StraightenIcon from "@mui/icons-material/Straighten";
import ConstructionIcon from "@mui/icons-material/Construction";
import ArchitectureIcon from "@mui/icons-material/Architecture";
import ShowChartIcon from "@mui/icons-material/ShowChart";

function Home() {
    const { t } = useTranslation();
    const theme = useTheme();
    const isDark = theme.palette.mode === "dark";

    return (
        <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary" }}>
            <Box sx={{ bgcolor: "background.paper", borderBottom: "1px solid", borderColor: "divider" }}>
                <Container maxWidth="lg">
                    <Box sx={{ py: { xs: 3.5, md: 4.5 } }}>
                        <Typography sx={{ color: "primary.main", fontSize: 12, fontWeight: 800, letterSpacing: 2, mb: 1 }}>
                            ELSIC_Dmytro
                        </Typography>
                        <Typography component="h1" sx={{ fontSize: { xs: "2rem", md: "2.7rem" }, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-.03em", mb: 1 }}>
                            {t("home.title")}
                        </Typography>
                        <Typography color="text.secondary" sx={{ maxWidth: 650, lineHeight: 1.6 }} >
                            {t("home.intro")}
                        </Typography>
                    </Box>
                </Container>
            </Box>

            <Container maxWidth="lg">
                <Box sx={{ py: { xs: 4, md: 5 } }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2.5 }}>
                        <Box sx={{ width: 4, height: 25, bgcolor: "primary.main", borderRadius: 1 }} />
                        <Typography component="h2" sx={{ fontSize: { xs: "1.5rem", md: "1.8rem" }, fontWeight: 800 }}>
                            {t("home.tools")}
                        </Typography>
                    </Box>

                    <Grid container spacing={2}>
                        <ToolCard
                            icon={<ArchitectureIcon />}
                            subTitle={t("home.tagCalc")}
                            caption={t("home.bendCaption")}
                            title={t("home.bendTitle")}
                            text={t("home.bendText")}
                            tags={<><Box component="span" sx={{ fontWeight: 700, color: "primary.main" }}>PVC</Box> • {t("home.bendTag")}</>}
                            path="/biegeberechnung"
                        />
                        <ToolCard
                            icon={<ShowChartIcon />}
                            subTitle={t("home.tagMeasure")}
                            caption={t("home.heatCaption")}
                            title={t("home.heatTitle")}
                            text={t("home.heatText")}
                            tags={<><Box component="span" sx={{ fontWeight: 700, color: "primary.main" }}>{t("home.line", { n: 1 })}</Box> • {t("home.line", { n: 2 })}</>}
                            path="/ingenieur-berechnungen"
                        />
                        {/* Разделы без path ещё не готовы: карточка неактивна, «Готовится» */}
                        <ToolCard
                            icon={<CalculateIcon />}
                            subTitle={t("home.tagCalc")}
                            caption={t("home.calcCaption")}
                            title={t("home.calcTitle")}
                            text={t("home.calcText")}
                            tags={<><Box component="span" sx={{ fontWeight: 700, color: "primary.main" }}>{t("home.calcTag")}</Box> • {t("home.calcTag2")}</>}
                        />
                        <ToolCard
                            icon={<StraightenIcon />}
                            subTitle={t("home.tagGeo")}
                            caption={t("home.geoCaption")}
                            title={t("home.geoTitle")}
                            text={t("home.geoText")}
                            tags={<><Box component="span" sx={{ fontWeight: 700, color: "primary.main" }}>{t("home.geoTag")}</Box> • {t("home.geoTag2")}</>}
                        />
                        <ToolCard
                            icon={<ConstructionIcon />}
                            subTitle={t("home.tagProd")}
                            caption={t("home.prodCaption")}
                            title={t("home.prodTitle")}
                            text={t("home.prodText")}
                            tags={<><Box component="span" sx={{ fontWeight: 700, color: "primary.main" }}>CNC</Box> • {t("home.prodTag2")}</>}
                        />
                    </Grid>

                    <Box sx={{ mt: 4, px: 2, py: 2, borderLeft: "3px solid", borderColor: "primary.main", bgcolor: isDark ? "rgba(255,255,255,.025)" : "rgba(40,150,170,.04)" }}>
                        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }} >
                            {t("home.disclaimer")}
                        </Typography>
                    </Box>
                </Box>
            </Container>
        </Box>
    );
}

// Карточка инструмента: открывается щелчком по всей карточке; без path — раздел ещё не готов
function ToolCard({ icon, subTitle, caption, title, text, tags, path }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const theme = useTheme();
    const isDark = theme.palette.mode === "dark";

    return (
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Paper
                onClick={path ? () => navigate(path) : undefined}
                elevation={0}
                sx={{
                    height: "100%",
                    minHeight: 145,
                    p: 2.5,
                    bgcolor: "background.paper",
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                    ...(path ? {
                        cursor: "pointer",
                        transition: "all .2s ease",
                        "&:hover": {
                            borderColor: "primary.main",
                            transform: "translateY(-2px)",
                            boxShadow: isDark ? "0 10px 30px rgba(0,0,0,.3)" : "0 10px 30px rgba(20,70,80,.10)"
                        }
                    } : { borderStyle: "dashed", filter: "grayscale(1)" })
                }}
            >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2 }}>
                    <Box sx={{ width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 1.5, bgcolor: isDark ? "rgba(80,190,210,.12)" : "rgba(40,150,170,.10)", color: "primary.main" }}>
                        {React.cloneElement(icon, { sx: { fontSize: 22 } })}
                    </Box>
                    <Box>
                        <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, color: "primary.main" }}>
                            {subTitle}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            {caption}
                        </Typography>
                    </Box>
                </Box>
                <Typography component="h3" sx={{ fontSize: "1.25rem", fontWeight: 700, mb: 0.7 }}>
                    {title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.55, mb: 1.5 }}>
                    {text}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                    <Typography variant="caption" color="text.secondary">
                        {tags}
                    </Typography>
                    {path ? (
                        <Button
                            component={Link}
                            to={path}
                            variant="contained"
                            size="small"
                            endIcon={<ArrowForwardIcon sx={{ fontSize: "17px !important" }} />}
                            onClick={(event) => event.stopPropagation()}
                            sx={{ textTransform: "none", fontWeight: 700, boxShadow: "none", px: 1.5, "&:hover": { boxShadow: "none" } }}
                        >
                            {t("common.open")}
                        </Button>
                    ) : (
                        <Chip label={t("home.inPreparation")} size="small" variant="outlined" sx={{ color: "text.secondary" }} />
                    )}
                </Box>
            </Paper>
        </Grid>
    );
}

export default Home;
