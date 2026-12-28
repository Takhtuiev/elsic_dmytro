import React,{StrictMode} from "react";
import ReactDOM from "react-dom/client";

import "./index.css";
import App from "./app/App.js";

import {Provider} from "react-redux";

import store from "./app/store/store";
import {AuthProvider} from "./shared/auth/AuthProvider";
import {languageReady} from "./shared/i18n";
import AccountLanguage from "./shared/i18n/AccountLanguage";

const root=ReactDOM.createRoot(
    document.getElementById("root")
);

// Сначала — тексты выбранного языка, чтобы страница не показалась на другом
languageReady.then(()=>root.render(
    <StrictMode>
        <AuthProvider>
            <AccountLanguage/>
            <Provider store={store}>
                <App/>
            </Provider>
        </AuthProvider>
    </StrictMode>
));
