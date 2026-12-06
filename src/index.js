import React,{StrictMode} from "react";
import ReactDOM from "react-dom/client";

import "./index.css";
import App from "./app/App.js";

import {Provider} from "react-redux";

import store from "./app/store/store";
import {AuthProvider} from "./shared/auth/AuthProvider";

const root=ReactDOM.createRoot(
    document.getElementById("root")
);

root.render(
    <StrictMode>
        <AuthProvider>
            <Provider store={store}>
                <App/>
            </Provider>
        </AuthProvider>
    </StrictMode>
);
