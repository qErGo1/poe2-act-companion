"use strict";
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const STORE = "stash-session.json";
const NINJA_TYPES = ["Currency", "Fragments", "Essences", "Runes", "SoulCores", "UncutGems", "LineageSupportGems", "Omens"];
function sessionPath(app) {
    return node_path_1.join(app.getPath("userData"), STORE);
}
function readSession(app) {
    try {
        return JSON.parse(node_fs_1.readFileSync(sessionPath(app), "utf8"));
    }
    catch {
        return {};
    }
}
function writeSession(app, value) {
    node_fs_1.writeFileSync(sessionPath(app), JSON.stringify(value));
}
function expiredError() {
    const error = new Error("Session expired - Sign in");
    error.expired = true;
    return error;
}
async function poeJson(url, session, authCall) {
    const response = await fetch(url, {
        headers: {
            Accept: "application/json",
            Cookie: `POESESSID=${session}`,
            "User-Agent": "POE2-Act-Companion"
        }
    });
    const challenged = Boolean(response.headers.get("cf-mitigated"));
    if (!challenged && (response.status === 401 || (response.status === 403 && authCall))) {
        throw expiredError();
    }
    if (challenged) {
        throw new Error("pathofexile.com asked for a browser check. Try again in a minute.");
    }
    // A dead session can be redirected to the login page instead of getting an error code.
    const landed = String(response.url || "");
    const type = String(response.headers.get("content-type") || "");
    if (/\/login(\b|\/|\?|$)/i.test(new URL(landed || String(url)).pathname) || (response.ok && /text\/html/i.test(type))) {
        throw expiredError();
    }
    if (!response.ok) {
        throw new Error(`The PoE site returned ${response.status}.`);
    }
    return response.json();
}
async function validateSession(session) {
    if (!session)
        return false;
    try {
        const profile = await poeJson("https://www.pathofexile.com/api/profile?realm=poe2", session, true);
        return Boolean(profile?.name);
    }
    catch {
        return false;
    }
}
async function priceBook(league) {
    const prices = new Map();
    let chaosPerDivine = null;
    for (const type of NINJA_TYPES) {
        const url = new URL("https://poe.ninja/poe2/api/economy/exchange/current/overview");
        url.searchParams.set("league", league);
        url.searchParams.set("type", type);
        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (!response.ok)
            continue;
        const page = await response.json();
        if (chaosPerDivine == null) {
            const chaos = (page.lines || []).find((line) => line.id === "chaos");
            if (typeof chaos?.primaryValue === "number" && chaos.primaryValue > 0)
                chaosPerDivine = 1 / chaos.primaryValue;
        }
        const names = new Map((page.items || []).map((item) => [item.id, item.name]));
        for (const line of page.lines || []) {
            if (typeof line.primaryValue !== "number")
                continue;
            const name = String(names.get(line.id) || "").toLowerCase();
            if (name)
                prices.set(name, line.primaryValue);
        }
    }
    return { prices, chaosPerDivine };
}
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const node_os_1 = require("node:os");
function unprotect(buffer) {
    const script = node_path_1.join(node_os_1.tmpdir(), "poe2-dpapi.ps1");
    const body = [
        "Add-Type -AssemblyName System.Security",
        "$in = [Convert]::FromBase64String('" + buffer.toString("base64") + "')",
        "$out = [System.Security.Cryptography.ProtectedData]::Unprotect($in, $null, 'CurrentUser')",
        "[Convert]::ToBase64String($out)"
    ].join("\r\n");
    node_fs_1.writeFileSync(script, body, "utf8");
    const output = node_child_process_1.execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
        encoding: "utf8",
        timeout: 20000,
        windowsHide: true
    });
    return Buffer.from(String(output).trim(), "base64");
}
function copyLocked(source) {
    const dest = node_path_1.join(node_os_1.tmpdir(), "poe2-cookie-" + Date.now() + "-" + Math.floor(Math.random() * 1000));
    try {
        node_fs_1.copyFileSync(source, dest);
        return dest;
    }
    catch {
        return "";
    }
}
function decryptCookie(blob, key) {
    if (!key || blob.length < 31)
        return "";
    const prefix = blob.subarray(0, 3).toString();
    if (prefix !== "v10" && prefix !== "v20")
        return "";
    const nonce = blob.subarray(3, 15);
    const rest = blob.subarray(15);
    for (let size = 16; size <= Math.min(rest.length, 96); size += 1) {
        try {
            const decipher = node_crypto_1.createDecipheriv("aes-256-gcm", key, nonce);
            decipher.setAuthTag(rest.subarray(size - 16, size));
            const plain = Buffer.concat([decipher.update(rest.subarray(0, size - 16)), decipher.final()]).toString("utf8");
            if (/^[a-f0-9]{32}$/i.test(plain))
                return plain;
        }
        catch {
            /* try the next length */
        }
    }
    return "";
}
function sessionsNear(buffer, key) {
    const text = buffer.toString("latin1");
    const found = new Set();
    let from = 0;
    while (from < text.length) {
        const host = text.toLowerCase().indexOf("pathofexile.com", from);
        if (host < 0)
            break;
        const slice = buffer.subarray(host, Math.min(buffer.length, host + 700));
        const nameAt = slice.toString("latin1").toLowerCase().indexOf("poesessid");
        if (nameAt >= 0) {
            const plain = slice.toString("latin1").slice(Math.max(0, nameAt - 80), nameAt + 80).match(/[a-f0-9]{32}/i);
            if (plain)
                found.add(plain[0]);
            const mark = slice.toString("latin1").indexOf("v10", nameAt);
            const mark20 = slice.toString("latin1").indexOf("v20", nameAt);
            const at = mark >= 0 ? mark : mark20;
            if (at >= 0) {
                const value = decryptCookie(slice.subarray(at, Math.min(slice.length, at + 140)), key);
                if (value)
                    found.add(value);
            }
        }
        from = host + 16;
    }
    return [...found];
}
function chromiumKey(userData) {
    try {
        const local = JSON.parse(node_fs_1.readFileSync(node_path_1.join(userData, "Local State"), "utf8"));
        const encoded = local?.os_crypt?.encrypted_key;
        if (!encoded)
            return null;
        return unprotect(Buffer.from(encoded, "base64").subarray(5));
    }
    catch {
        return null;
    }
}
function browserSessions() {
    const found = [];
    const local = process.env.LOCALAPPDATA || "";
    const roaming = process.env.APPDATA || "";
    const chromium = [
        node_path_1.join(local, "Google", "Chrome", "User Data"),
        node_path_1.join(local, "Microsoft", "Edge", "User Data"),
        node_path_1.join(local, "BraveSoftware", "Brave-Browser", "User Data")
    ];
    for (const root of chromium) {
        if (!node_fs_1.existsSync(root))
            continue;
        const key = chromiumKey(root);
        for (const profile of ["Default", "Profile 1", "Profile 2", "Profile 3"]) {
            for (const rel of ["Network/Cookies", "Cookies"]) {
                const source = node_path_1.join(root, profile, rel);
                if (!node_fs_1.existsSync(source))
                    continue;
                const copy = copyLocked(source);
                if (!copy)
                    continue;
                try {
                    found.push(...sessionsNear(node_fs_1.readFileSync(copy), key));
                }
                catch {
                    /* ignore a locked or odd profile */
                }
            }
        }
    }
    const profiles = node_path_1.join(roaming, "Mozilla", "Firefox", "Profiles");
    if (node_fs_1.existsSync(profiles)) {
        for (const profile of node_fs_1.readdirSync(profiles)) {
            const source = node_path_1.join(profiles, profile, "cookies.sqlite");
            if (!node_fs_1.existsSync(source))
                continue;
            const copy = copyLocked(source);
            if (!copy)
                continue;
            try {
                found.push(...sessionsNear(node_fs_1.readFileSync(copy), null));
            }
            catch {
                /* ignore */
            }
        }
    }
    return [...new Set(found)].slice(0, 6);
}
async function fetchBrowserSession() {
    for (const session of browserSessions()) {
        try {
            const profile = await poeJson("https://www.pathofexile.com/api/profile?realm=poe2", session, true);
            if (profile?.name)
                return session;
        }
        catch {
            /* try the next saved login */
        }
    }
    return "";
}
async function findSession(saved) {
    if (saved.session && !saved.invalid)
        return saved.session;
    // The in-app sign-in window keeps its own cookie; use it when it is still good.
    const signin = require("./poe-signin");
    const fromApp = await signin.readPartitionSession();
    if (fromApp && fromApp !== saved.session && await validateSession(fromApp))
        return fromApp;
    // Fallback: a login already saved in a local browser.
    const fromBrowser = await fetchBrowserSession();
    if (fromBrowser && fromBrowser !== saved.session)
        return fromBrowser;
    return "";
}
async function scanStash(app) {
    try {
        return await scanStashOnce(app);
    }
    catch (error) {
        if (error && error.expired) {
            const saved = readSession(app);
            saved.invalid = true;
            writeSession(app, saved);
            return { ok: false, expired: true, needsSession: true, message: "Session expired - Sign in" };
        }
        throw error;
    }
}
async function signInAndScan(app) {
    const signin = require("./poe-signin");
    const result = await signin.openSignIn({ validate: validateSession });
    if (!result || !result.ok || !result.session) {
        const saved = readSession(app);
        return { ok: false, needsSession: true, cancelled: true, expired: Boolean(saved.invalid), message: "Sign-in was not finished." };
    }
    const saved = readSession(app);
    saved.session = result.session;
    saved.invalid = false;
    writeSession(app, saved);
    // Retry the scan once with the new login.
    return scanStash(app);
}
async function signInOnly(app) {
    const signin = require("./poe-signin");
    const result = await signin.openSignIn({ validate: validateSession });
    if (result && result.ok && result.session) {
        const saved = readSession(app);
        saved.session = result.session;
        saved.invalid = false;
        writeSession(app, saved);
    }
    return { ...publicStatus(app), cancelled: !(result && result.ok) };
}
async function scanStashOnce(app) {
    const saved = readSession(app);
    const wasInvalid = Boolean(saved.invalid);
    const session = await findSession(saved);
    if (!session) {
        return { ok: false, needsSession: true, expired: wasInvalid, message: wasInvalid ? "Session expired - Sign in" : "Sign in to pathofexile.com once. The session stays on this PC." };
    }
    if (session !== saved.session) {
        saved.session = session;
        saved.invalid = false;
    }
    const profile = await poeJson("https://www.pathofexile.com/api/profile?realm=poe2", saved.session, true);
    const account = profile?.name || saved.account;
    if (!account)
        throw new Error("The session did not reveal an account name.");
    if (saved.account && account !== saved.account) {
        saved.baselineAt = 0;
        saved.baselineDivine = 0;
    }
    saved.invalid = false;
    const characters = await poeJson("https://www.pathofexile.com/character-window/get-characters?realm=poe2", saved.session);
    const list = Array.isArray(characters) ? characters : characters?.characters || [];
    const character = list.find((row) => row.league && !/standard|hardcore/i.test(row.league)) || list[0];
    const league = character?.league || saved.league;
    if (!league)
        throw new Error("No league character was found for this account.");
    const book = await priceBook(league);
    let tabs = 1;
    let divine = 0;
    let priced = 0;
    for (let index = 0; index < tabs && index < 40; index += 1) {
        const url = new URL("https://www.pathofexile.com/character-window/get-stash-items");
        url.searchParams.set("accountName", account);
        url.searchParams.set("realm", "poe2");
        url.searchParams.set("league", league);
        url.searchParams.set("tabIndex", String(index));
        if (index === 0)
            url.searchParams.set("tabs", "1");
        const page = await poeJson(url, saved.session);
        if (index === 0)
            tabs = Math.min(40, Number(page?.numTabs) || (page?.tabs || []).length || 1);
        for (const item of page?.items || []) {
            const name = String(item.typeLine || item.baseType || "").toLowerCase();
            const worth = book.prices.get(name);
            if (typeof worth !== "number")
                continue;
            const count = Number(item.stackSize) || 1;
            divine += worth * count;
            priced += count;
        }
        if (index + 1 < tabs)
            await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const now = Date.now();
    if (!saved.baselineAt) {
        saved.baselineAt = now;
        saved.baselineDivine = divine;
    }
    saved.account = account;
    saved.league = league;
    saved.lastDivine = divine;
    saved.lastAt = now;
    writeSession(app, saved);
    const hours = Math.max(1 / 60, (now - saved.baselineAt) / 3600000);
    const gain = divine - (saved.baselineDivine || 0);
    return {
        ok: true,
        account,
        league,
        divine,
        gain,
        perHour: gain / hours,
        priced,
        tabs
    };
}
function publicStatus(app) {
    const saved = readSession(app);
    return {
        hasSession: Boolean(saved.session) && !saved.invalid,
        expired: Boolean(saved.invalid),
        account: saved.account || "",
        league: saved.league || "",
        divine: saved.lastDivine || 0,
        gain: (saved.lastDivine || 0) - (saved.baselineDivine || 0),
        perHour: saved.baselineAt ? ((saved.lastDivine || 0) - (saved.baselineDivine || 0)) / Math.max(1 / 60, (Date.now() - saved.baselineAt) / 3600000) : 0,
        scannedAt: saved.lastAt || 0
    };
}
function saveSessionId(app, session) {
    const saved = readSession(app);
    saved.session = String(session || "").trim();
    saved.invalid = false;
    saved.baselineAt = 0;
    saved.baselineDivine = 0;
    saved.lastDivine = 0;
    writeSession(app, saved);
    return publicStatus(app);
}
function resetBaseline(app) {
    const saved = readSession(app);
    saved.baselineAt = 0;
    saved.baselineDivine = 0;
    writeSession(app, saved);
    return publicStatus(app);
}
module.exports = { scanStash, signInAndScan, signInOnly, validateSession, publicStatus, saveSessionId, resetBaseline };
