import {IconButton, useTheme} from "@mui/material";
import { useTranslation } from 'react-i18next';
import {useColorMode} from "../../theme/ColorModeProvider";
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import Tooltip from "@mui/material/Tooltip";


function ThemeSwitch() {
    const { t } = useTranslation();
    const theme = useTheme();
    const colorMode = useColorMode();

    return (
        <Tooltip title={theme.palette.mode === 'light' ? t("nav.darkTheme") : t("nav.lightTheme")}>
            <IconButton
                onClick={colorMode.toggleColorMode}
                aria-label={t("nav.switchTheme")}
            >
                {theme.palette.mode === 'dark' ? <Brightness7Icon /> : <Brightness4Icon />}
            </IconButton>
        </Tooltip>
    );
}

export default ThemeSwitch;