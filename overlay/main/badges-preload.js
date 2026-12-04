"use strict";
// Preload for the price badge windows only: a fixed set of channels, nothing else.
const electron_1 = require("electron");
const INVOKE = new Set(["badges:init", "badges:refs"]);
const SEND = new Set(["badges:result", "badges:error", "badges:debug-frame"]);
const LISTEN = new Set(["badges:show", "badges:prices"]);
electron_1.contextBridge.exposeInMainWorld("poeBadges", {
    invoke: (channel, payload) => (INVOKE.has(channel) ? electron_1.ipcRenderer.invoke(channel, payload) : Promise.reject(new Error("blocked"))),
    send: (channel, payload) => { if (SEND.has(channel)) electron_1.ipcRenderer.send(channel, payload); },
    on: (channel, listener) => {
        if (!LISTEN.has(channel)) return () => undefined;
        const wrapped = (_event, payload) => listener(payload);
        electron_1.ipcRenderer.on(channel, wrapped);
        return () => electron_1.ipcRenderer.off(channel, wrapped);
    }
});
