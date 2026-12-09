import React,{lazy} from "react";
import {
    BrowserRouter,
    Route,
    Routes
} from "react-router-dom";

import "@fontsource/roboto/300.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";

import {Box} from "@mui/system";

import {ColorModeContextProvider} from "../shared/theme/ColorModeProvider";
import NavigationTabs from "../shared/layout/navigation/NavigationTabs";
import Footer from "../shared/layout/Footer";
import ScrollToTop from "../shared/layout/ScrollToTop";
import Protect from "../shared/auth/Protect";

import Biegeberechnung from "../features/bending/Biegeberechnung";

import MyAccount from "../pages/account/MyAccount";
import AccessDenied from "../shared/auth/AccessDenied";
import Administration from "../pages/admin/Administration";
import SignIn from "../pages/SignIn";
import Datenschutz from "../pages/Datenschutz";
import HeatingMethodologyPage from "../features/bending/docs/HeatingMethodologyPage";
import HeatingMethodologyPageDe from "../features/bending/docs/HeatingMethodologyPageDe";
import DialogManager from "./dialogs/DialogManager";
import IngenieurBerechnungen from "../pages/IngenieurBerechnungen";

const Home=lazy(
    ()=>import("../pages/Home")
);

const Contacts=lazy(
    ()=>import("../pages/Contacts")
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

function AppLayout(){
    return(
        <>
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
                        maxWidth:"lg",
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
                            path="/contacts"
                            element={<Contacts/>}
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
                                <HeatingMethodologyPage/>
                            }
                        />

                        <Route
                            path="/heating-methodology_de"
                            element={
                                <HeatingMethodologyPageDe/>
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
                            element={
                                <NotFound
                                    message="Invalid URL..."
                                />
                            }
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
        </>
    );
}

export default function App(){
    return <AppContent/>;
}