const { createProxyMiddleware } = require("http-proxy-middleware");

// Адрес локального бекенда (elsic-dmytro-api: npm run dev)
const API_TARGET = process.env.API_PROXY_TARGET || "http://localhost:3001";

module.exports = function (app) {
    // /api/* → бекенд. Как и на Render, браузер видит один домен, поэтому cookie сессии работают
    app.use(createProxyMiddleware({ target: API_TARGET, pathFilter: "/api", xfwd: true }));
};
