"use strict";
// In-app sign-in to pathofexile.com. The login happens in a normal window with its
// own persistent partition; the app only reads the POESESSID cookie from it.
const electron_1 = require("electron");
const PARTITION = "persist:poe";
const LOGIN_URL = "https://www.pathofexile.com/login";
const COOKIE_NAME = "POESESSID";
let pending = null;
function isPoeDomain(domain) {
    const host = String(domain || "").replace(/^\./, "").toLowerCase();
    return host === "pathofexile.com" || host.endsWith(".pathofexile.com");
}
function chromeUserAgent() {
    // Electron's own user agent minus the Electron and app tokens, so the site sees plain Chrome.
    return electron_1.app.userAgentFallback
        .replace(/\s*Electron\/\S+/i, "")
        .replace(/\s*poe2-act-companion-overlay\/\S+/i, "")
        .replace(/\s*POE2 Act Companion Overlay\/\S+/i, "");
}
function poeSession() {
    const ses = electron_1.session.fromPartition(PARTITION);
    ses.setUserAgent(chromeUserAgent());
    return ses;
}
async function readPartitionSession() {
    try {
        const cookies = await poeSession().cookies.get({ name: COOKIE_NAME });
        const found = cookies.find((cookie) => isPoeDomain(cookie.domain) && cookie.value);
        return found ? found.value : "";
    }
    catch {
        return "";
    }
}
async function clearPartitionSession() {
    try {
        const ses = poeSession();
        const cookies = await ses.cookies.get({ name: COOKIE_NAME });
        for (const cookie of cookies) {
            if (!isPoeDomain(cookie.domain))
                continue;
            const host = String(cookie.domain).replace(/^\./, "");
            await ses.cookies.remove(`https://${host}${cookie.path || "/"}`, COOKIE_NAME);
        }
    }
    catch {
        /* nothing to clear */
    }
}
// validate(session) -> Promise<boolean>: true when pathofexile.com accepts the session.
function openSignIn(options) {
    if (pending) {
        if (pending.win && !pending.win.isDestroyed()) {
            pending.win.show();
            pending.win.focus();
        }
        return pending.promise;
    }
    const validate = options && typeof options.validate === "function" ? options.validate : async () => true;
    const ses = poeSession();
    const state = { win: null, promise: null };
    state.promise = new Promise((resolve) => {
        let done = false;
        let checking = false;
        const win = new electron_1.BrowserWindow({
            width: 980,
            height: 760,
            title: "Sign in to pathofexile.com",
            autoHideMenuBar: true,
            show: false,
            alwaysOnTop: true,
            webPreferences: {
                partition: PARTITION,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
                webSecurity: true
            }
        });
        state.win = win;
        win.setMenuBarVisibility(false);
        const finish = (result) => {
            if (done)
                return;
            done = true;
            ses.cookies.removeListener("changed", onChanged);
            pending = null;
            if (!win.isDestroyed())
                win.destroy();
            resolve(result);
        };
        const tryValue = async (value) => {
            if (done || checking || !value)
                return;
            checking = true;
            try {
                if (await validate(value))
                    finish({ ok: true, session: value });
            }
            catch {
                /* not logged in yet */
            }
            finally {
                checking = false;
            }
        };
        const onChanged = (_event, cookie, _cause, removed) => {
            if (removed || !cookie || cookie.name !== COOKIE_NAME || !isPoeDomain(cookie.domain))
                return;
            void tryValue(cookie.value);
        };
        ses.cookies.on("changed", onChanged);
        // The cookie can be set before the account page loads; check after each page load too.
        win.webContents.on("did-finish-load", () => {
            void readPartitionSession().then(tryValue);
        });
        // Keep any popup (Steam, Xbox, PlayStation login) inside this window.
        win.webContents.setWindowOpenHandler(({ url }) => {
            if (/^https:\/\//i.test(url))
                void win.loadURL(url);
            return { action: "deny" };
        });
        win.webContents.on("will-navigate", (event, url) => {
            if (!/^https:\/\//i.test(url))
                event.preventDefault();
        });
        win.on("closed", () => finish({ ok: false, cancelled: true }));
        win.once("ready-to-show", () => win.show());
        void win.loadURL(LOGIN_URL).catch(() => {
            if (!win.isDestroyed())
                win.show();
        });
    });
    pending = state;
    return state.promise;
}
module.exports = { openSignIn, readPartitionSession, clearPartitionSession, isPoeDomain, chromeUserAgent, PARTITION, LOGIN_URL };
