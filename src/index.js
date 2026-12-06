import React,{StrictMode} from "react";
import ReactDOM from "react-dom/client";

import "./index.css";
import App from "./app/App.js";

import {ClerkProvider} from "@clerk/clerk-react";
import {Provider} from "react-redux";

import store from "./app/store/store";
import ClerkOrgInitializer from "./shared/auth/ClerkOrgInitializer";

const PUBLISHABLE_KEY =
    process.env.REACT_APP_CLERK_PUBLISHABLE_KEY;

if(!PUBLISHABLE_KEY){
    throw new Error("Missing Clerk Publishable Key");
}

const root=ReactDOM.createRoot(
    document.getElementById("root")
);

root.render(
    <StrictMode>
        <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
            <Provider store={store}>
                <ClerkOrgInitializer/>
                <App/>
            </Provider>
        </ClerkProvider>
    </StrictMode>
);
