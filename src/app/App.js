import React,{lazy} from "react";
import {
    BrowserRouter,
    Navigate,
    Route,
    Routes,
    useLocation
} from "react-router-dom";

import "@fontsource/roboto/300.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";

import {Box} from "@mui/system";

import {ColorModeContextProvider} from "../shared/theme/ColorModeProvider";
import NavigationTabs from "../shared/layout/navigation/NavigationTabs";
import Footer from "../shared/layout/Footer";
import {PageActionsProvider} from "../shared/layout/PageActions";
import ScrollToTop from "../shared/layout/ScrollToTop";
import Protect from "../shared/auth/Protect";

import Biegeberechnung from "../features/bending/Biegeberechnung";

import MyAccount from "../pages/account/MyAccount";
import AccessDenied from "../shared/auth/AccessDenied";
import Administration from "../pages/admin/Administration";
import SignIn from "../pages/SignIn";
import Datenschutz from "../pages/Datenschutz";
import DialogManager from "./dialogs/DialogManager";
import IngenieurBerechnungen from "../pages/IngenieurBerechnungen";

const HeatingMethodology=lazy(
    ()=>import("../features/bending/docs/HeatingMethodology")
);

const Home=lazy(
    ()=>import("../pages/Home")
);

const NotFound=lazy(
    ()=>import("../pages/NotFound")
);

function AppContent(){
    return(
        <ColorModeContextProvider>
            <BrowserRouter>
                <AppLayout/>
            </BrowserRouter>
        </ColorModeContextProvider>
    );
}

// Расчёт гибки использует широкий экран (три графика в ряд), остальные страницы — обычной ширины
const WIDE_PATHS=["/biegeberechnung"];

function AppLayout(){
    const {pathname}=useLocation();
    return(
        <PageActionsProvider>
            <ScrollToTop/>

            <Box
                display="flex"
                flexDirection="column"
                minHeight="100vh"
            >
                <Box width="100%">
                    <NavigationTabs/>
                </Box>

                <Box
                    sx={{
                        width:"100%",
                        minHeight:"100vh",
                        maxWidth:WIDE_PATHS.includes(pathname)?1680:"lg",
                        mx:"auto"
                    }}
                >
                    <Routes>

                        <Route
                            path="/"
                            element={<Home/>}
                        />

                        <Route
                            path="/home"
                            element={<Home/>}
                        />

                        <Route
                            path="/sign-in"
                            element={<SignIn/>}
                        />

                        <Route
                            path="/my_account/*"
                            element={<MyAccount/>}
                        />

                        <Route
                            path="/biegeberechnung"
                            element={
                                <Protect
                                    permission="calculation:use"
                                    fallback={<AccessDenied/>}
                                >
                                    <Biegeberechnung/>
                                </Protect>
                            }
                        />

                        {/* Роут для инженерных расчетов с проверкой прав доступа */}
                        <Route
                            path="/ingenieur-berechnungen"
                            element={
                                <Protect
                                    permission="calculation:use"
                                    fallback={<AccessDenied />}
                                >
                                    <IngenieurBerechnungen />
                                </Protect>
                            }
                        />

                        <Route
                            path="/heating-methodology"
                            element={
                                <HeatingMethodology/>
                            }
                        />

                        {/* прежний адрес немецкой страницы */}
                        <Route
                            path="/heating-methodology_de"
                            element={
                                <Navigate to="/heating-methodology?lang=de" replace/>
                            }
                        />

                        <Route
                            path="/administration"
                            element={
                                <Protect
                                    permission="users:manage"
                                    fallback={<AccessDenied/>}
                                >
                                    <Administration/>
                                </Protect>
                            }
                        />

                        <Route
                            path="/datenschutz"
                            element={<Datenschutz/>}
                        />

                        <Route
                            path="*"
                            element={<NotFound/>}
                        />

                    </Routes>
                </Box>

                <Box
                    width="100%"
                    mt="auto"
                >
                    <Footer/>
                </Box>
            </Box>

            <DialogManager/>
        </PageActionsProvider>
    );
}

export default function App(){
    return <AppContent/>;
}