"use strict";
// Preload for the price check panel only: a fixed set of channels, nothing else.
const electron_1 = require("electron");
const INVOKE = new Set(["pc:search", "pc:open", "pc:close", "pc:pin", "pc:cooldown", "pc:edit"]);
const LISTEN = new Set(["pc:item", "pc:results", "pc:busy", "pc:cooldown"]);
electron_1.contextBridge.exposeInMainWorld("poePriceCheck", {
    invoke: (channel, payload) => (INVOKE.has(channel) ? electron_1.ipcRenderer.invoke(channel, payload) : Promise.reject(new Error("blocked"))),
    on: (channel, listener) => {
        if (!LISTEN.has(channel)) return () => undefined;
        const wrapped = (_event, payload) => listener(payload);
        electron_1.ipcRenderer.on(channel, wrapped);
        return () => electron_1.ipcRenderer.off(channel, wrapped);
    }
});
