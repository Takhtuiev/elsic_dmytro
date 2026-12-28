import React from "react";
import { useTranslation } from "react-i18next";
import {
    Typography,
    Link,
    Divider,
    Box,
} from "@mui/material";
import {Link as RouterLink} from "react-router-dom";

function Footer() {
    const { t } = useTranslation();
    return (
        <Box
            component="footer"
            sx={{
                backgroundColor: "#172f3b",
                color: "#fff",
                mt: "auto",
            }}
        >
            <Box
                sx={{
                    maxWidth: 1200,
                    mx: "auto",
                    px: {xs: 2, sm: 3, md: 4},
                }}
            >
                <Box
                    sx={{
                        py: {xs: 4, md: 5},
                        display: "flex",
                        flexDirection: {xs: "column", md: "row"},
                        justifyContent: "space-between",
                        alignItems: {xs: "flex-start", md: "center"},
                        gap: 4,
                    }}
                >
                    <Box sx={{maxWidth: 430}}>
                        <Typography
                            sx={{
                                fontSize: "1.35rem",
                                fontWeight: 700,
                                letterSpacing: 1,
                                mb: 1,
                            }}
                        >
                            ELSIC_Dmytro
                        </Typography>

                        <Typography
                            variant="body2"
                            sx={{
                                color: "rgba(255,255,255,.6)",
                                lineHeight: 1.7,
                            }}
                        >
                            {t("footer.about")}
                        </Typography>
                    </Box>

                    <Box
                        sx={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: {xs: 2, sm: 3},
                        }}
                    >
                        <FooterLink href="/">
                            {t("nav.home")}
                        </FooterLink>

                        <FooterLink href="/biegeberechnung">
                            {t("nav.bending")}
                        </FooterLink>

                        <FooterLink href="/datenschutz">
                            {t("nav.privacy")}
                        </FooterLink>
                    </Box>
                </Box>

                <Divider
                    sx={{
                        borderColor: "rgba(255,255,255,.12)",
                    }}
                />

                <Box
                    sx={{
                        py: 2.5,
                        display: "flex",
                        flexDirection: {xs: "column", sm: "row"},
                        justifyContent: "space-between",
                        alignItems: {xs: "flex-start", sm: "center"},
                        gap: 1.5,
                    }}
                >
                    <Typography
                        variant="caption"
                        sx={{
                            color: "rgba(255,255,255,.4)",
                        }}
                    >
                        © {new Date().getFullYear()} ELSIC_Dmytro
                    </Typography>

                    <Typography
                        variant="caption"
                        sx={{
                            color: "rgba(255,255,255,.4)",
                        }}
                    >
                        {t("footer.disclaimer")}
                    </Typography>

                    <Typography
                        variant="caption"
                        sx={{
                            color: "rgba(255,255,255,.4)",
                        }}
                    >
                        {t("footer.author")}
                    </Typography>
                </Box>
            </Box>
        </Box>
    );
}

function FooterLink({href, children}) {
    return (
        <Link
            component={RouterLink}
            to={href}
            underline="none"
            sx={{
                color: "rgba(255,255,255,.65)",
                fontSize: 14,
                transition: "color .2s ease",
                "&:hover": {
                    color: "#fff",
                },
            }}
        >
            {children}
        </Link>
    );
}

export default Footer;
