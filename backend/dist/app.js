"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Entry point. On cPanel the compiled file, dist/app.js, is the "Application startup file".
const config_1 = require("./config");
const createApp_1 = require("./createApp");
process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection:', reason);
});
(0, createApp_1.createApp)().listen(config_1.config.port, () => {
    console.log(`CodeKids API listening (${config_1.config.nodeEnv}, M-Pesa ${config_1.config.mpesa.env})`);
});
