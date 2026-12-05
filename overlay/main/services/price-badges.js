"use strict";
// Price badges: small poe.ninja prices over currency-type items in the inventory and stash.
// Read-only screen capture of the game's display only. No input, no memory reads, no game files.
// Main side: settings, poe.ninja data, icon cache, and two windows:
//  - a hidden vision window that captures the screen at 2 fps and finds/matches slots,
//  - a transparent, click-through overlay that draws the badges.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startPriceBadges = startPriceBadges;
const electron_1 = require("electron");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const { appendFileSync, statSync, writeFileSync, existsSync } = node_fs_1;
const node_crypto_1 = require("node:crypto");
const NINJA = "https://poe.ninja/poe2/api/economy";
const ICON_BASE = "https://web.poecdn.com";
// Non-gear exchange categories. Uncut gems and flux share one icon across levels, so they are left out.
const TYPES = ["Currency", "Fragments", "Abyss", "Essences", "SoulCores", "Idols", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "LineageSupportGems"];
const SKIP_NAME = /^(Uncut |Thaumaturgic Flux)/i;
const PRICE_TTL_MS = 10 * 60 * 1000;
const TICK_MS = 2000;
const BADGE_OPACITY = 0.99;
function userFile(name) {
    return (0, node_path_1.join)(electron_1.app.getPath("userData"), name);
}
// Small rolling log for support (no screen content, only window and state events).
let logBytes = 0;
function plog(message) {
    try {
        const file = userFile("price-badges.log");
        if (logBytes === 0) {
            try { if (statSync(file).size > 120000) writeFileSync(file, ""); } catch { /* new file */ }
        }
        const line = new Date().toISOString() + " " + message + "\n";
        logBytes += line.length;
        appendFileSync(file, line);
    }
    catch { /* logging must never break the overlay */ }
}
function loadSettings() {
    try {
        const raw = JSON.parse((0, node_fs_1.readFileSync)(userFile("price-badges.json"), "utf8"));
        return { enabled: raw.enabled !== false };
    }
    catch {
        return { enabled: true };
    }
}
function saveSettings(settings) {
    try {
        (0, node_fs_1.writeFileSync)(userFile("price-badges.json"), JSON.stringify({ enabled: settings.enabled !== false }, null, 2));
    }
    catch { /* settings stay in memory */ }
}
async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok)
        throw new Error("HTTP " + response.status);
    return response.json();
}
async function currentLeague() {
    try {
        const list = await getJson(NINJA + "/leagues");
        const found = (list || []).map((row) => row.name || "").find((name) => name && !/^(standard|hardcore)$/i.test(name) && !/^hc\b/i.test(name));
        if (found)
            return found;
    }
    catch { /* fall back */ }
    return "Forbidden Rites";
}
async function loadBook() {
    const league = await currentLeague();
    const items = new Map();
    let rates = null;
    for (const type of TYPES) {
        try {
            const url = new URL(NINJA + "/exchange/current/overview");
            url.searchParams.set("league", league);
            url.searchParams.set("type", type);
            const page = await getJson(url);
            const meta = new Map();
            for (const item of [...(page.items || []), ...((page.core && page.core.items) || [])])
                meta.set(item.id, item);
            if (page.core && page.core.rates && !rates) {
                const r = page.core.rates;
                rates = { chaos: r.chaos > 0 ? 1 / r.chaos : null, exalted: r.exalted > 0 ? 1 / r.exalted : null };
            }
            for (const line of page.lines || []) {
                const item = meta.get(line.id);
                if (!item || !item.image || SKIP_NAME.test(item.name || ""))
                    continue;
                if (typeof line.primaryValue !== "number" || !(line.primaryValue > 0))
                    continue;
                const id = (item.category || type) + ":" + item.id;
                items.set(id, { id, name: item.name, image: item.image, divine: line.primaryValue });
            }
        }
        catch { /* one category failing should not drop the rest */ }
    }
    return { league, rates, items: [...items.values()], at: Date.now() };
}
async function iconBitmap(image) {
    const dir = userFile("price-badge-icons");
    (0, node_fs_1.mkdirSync)(dir, { recursive: true });
    const file = (0, node_path_1.join)(dir, (0, node_crypto_1.createHash)("sha1").update(image).digest("hex") + ".png");
    let buffer = null;
    if ((0, node_fs_1.existsSync)(file))
        buffer = (0, node_fs_1.readFileSync)(file);
    else {
        const response = await fetch(ICON_BASE + image);
        if (!response.ok)
            throw new Error("HTTP " + response.status);
        buffer = Buffer.from(await response.arrayBuffer());
        (0, node_fs_1.writeFileSync)(file, buffer);
    }
    const native = electron_1.nativeImage.createFromBuffer(buffer);
    const size = native.getSize();
    if (!size.width || size.width !== size.height)
        return null;
    const bgra = native.toBitmap();
    const rgba = new Uint8Array(bgra.length);
    for (let i = 0; i < bgra.length; i += 4) {
        rgba[i] = bgra[i + 2];
        rgba[i + 1] = bgra[i + 1];
        rgba[i + 2] = bgra[i];
        rgba[i + 3] = bgra[i + 3];
    }
    return { width: size.width, height: size.height, rgba };
}
class PriceBadges {
    constructor(host) {
        this.host = host;
        this.settings = loadSettings();
        this.vision = null;
        this.overlay = null;
        this.display = null;
        this.book = null;
        this.bookPromise = null;
        this.status = { state: "idle", panels: [], cells: 0, ms: 0 };
        this.lastShown = false;
        this.latest = null;
        this.lastAssert = 0;
        this.emptySince = 0;
        this.hideTimer = null;
        this.latestHasCells = false;
        this.inactiveTicks = 0;
        this.registerIpc();
        // Support test pattern: replaces the real badge layer while the flag file exists.
        this.test = require("./badge-test").startBadgeTest(plog);
        if (this.test) {
            this.status = { state: "error", message: "badge layer test pattern is on (price-badges-test.flag)", panels: [], cells: 0, ms: 0 };
            return;
        }
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.tick();
    }
    isActive() {
        const host = this.host;
        return this.settings.enabled && host.gameRunning === true && !host.isQuitting;
    }
    publicState() {
        return {
            enabled: this.settings.enabled,
            gameRunning: this.host.gameRunning === true,
            running: Boolean(this.vision),
            status: this.status,
            league: this.book ? this.book.league : null,
            priced: this.book ? this.book.items.length : 0,
            layer: Boolean(this.overlay && !this.overlay.isDestroyed() && this.lastShown && this.overlay.isVisible())
        };
    }
    fromVision(event) {
        return this.vision && !this.vision.isDestroyed() && event.sender === this.vision.webContents;
    }
    registerIpc() {
        electron_1.ipcMain.handle("app:badges-get", async () => this.publicState());
        electron_1.ipcMain.handle("app:badges-set", async (_event, patch) => {
            if (patch && typeof patch.enabled === "boolean") {
                this.settings.enabled = patch.enabled;
                saveSettings(this.settings);
                this.tick();
            }
            return this.publicState();
        });
        electron_1.ipcMain.handle("badges:init", async (event) => {
            if (!this.fromVision(event))
                return null;
            const display = this.display || this.pickDisplay();
            const width = Math.round(display.size.width * display.scaleFactor);
            const height = Math.round(display.size.height * display.scaleFactor);
            let sourceId = null;
            try {
                const sources = await electron_1.desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
                const match = sources.find((source) => String(source.display_id) === String(display.id)) || sources[0];
                sourceId = match ? match.id : null;
            }
            catch { /* reported below */ }
            const debug = (0, node_fs_1.existsSync)(userFile("price-badges-debug.flag"));
            return { sourceId, width, height, debug };
        });
        electron_1.ipcMain.handle("badges:refs", async (event) => {
            if (!this.fromVision(event))
                return null;
            const book = await this.ensureBook();
            if (!book)
                return null;
            const out = [];
            const queue = book.items.slice();
            const worker = async () => {
                while (queue.length) {
                    const item = queue.shift();
                    try {
                        const bitmap = await iconBitmap(item.image);
                        if (bitmap)
                            out.push({ id: item.id, name: item.name, group: item.image, divine: item.divine, ...bitmap });
                    }
                    catch { /* skip this icon */ }
                }
            };
            await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
            return { league: book.league, rates: book.rates, refs: out };
        });
        electron_1.ipcMain.on("badges:result", (event, payload) => {
            if (!this.fromVision(event) || !payload)
                return;
            this.status = { state: "running", panels: payload.panels || [], cells: (payload.cells || []).length, ms: payload.ms || 0, frames: payload.frames || 0, frame: payload.width + "x" + payload.height, path: payload.path || "", heap: payload.heap };
            this.showCells(payload);
        });
        electron_1.ipcMain.on("badges:error", (event, message) => {
            if (!this.fromVision(event))
                return;
            this.status = { state: "error", message: String(message || "").slice(0, 300), panels: [], cells: 0, ms: 0 };
        });
        electron_1.ipcMain.on("badges:debug-frame", (event, payload) => {
            if (!this.fromVision(event) || !payload)
                return;
            try {
                const dir = userFile("price-badge-debug");
                (0, node_fs_1.mkdirSync)(dir, { recursive: true });
                const files = (0, node_fs_1.readdirSync)(dir).filter((name) => name.endsWith(".png")).sort();
                while (files.length >= 12)
                    (0, node_fs_1.unlinkSync)((0, node_path_1.join)(dir, files.shift()));
                const stamp = new Date().toISOString().replace(/[:.]/g, "-");
                if (payload.png && payload.png.length)
                    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, stamp + "-" + String(payload.tag || "frame").replace(/[^a-z0-9-]/gi, "") + ".png"), Buffer.from(payload.png));
                if (payload.json)
                    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, stamp + ".json"), String(payload.json));
            }
            catch { /* debug only */ }
        });
    }
    async ensureBook() {
        if (this.book && Date.now() - this.book.at < PRICE_TTL_MS)
            return this.book;
        if (!this.bookPromise) {
            this.bookPromise = loadBook().then((book) => {
                if (book.items.length)
                    this.book = book;
                return this.book;
            }).catch(() => this.book).finally(() => { this.bookPromise = null; });
        }
        return this.bookPromise;
    }
    pickDisplay() {
        const overlay = this.host.overlayWindow;
        if (overlay && !overlay.isDestroyed())
            return electron_1.screen.getDisplayMatching(overlay.getBounds());
        return electron_1.screen.getPrimaryDisplay();
    }
    tick() {
        if (!this.isActive()) {
            // A single failed process poll must not tear the windows down and rebuild them.
            this.inactiveTicks++;
            if ((this.vision || this.overlay) && (this.inactiveTicks >= 3 || !this.settings.enabled)) {
                plog("stop windows (inactive)");
                this.stopWindows();
            }
            if (this.vision || this.overlay)
                return;
            this.status = { state: this.settings.enabled ? "waiting" : "off", panels: [], cells: 0, ms: 0 };
            return;
        }
        this.inactiveTicks = 0;
        const display = this.pickDisplay();
        const changed = this.display && (this.display.id !== display.id || this.display.scaleFactor !== display.scaleFactor ||
            this.display.bounds.width !== display.bounds.width || this.display.bounds.height !== display.bounds.height ||
            this.display.bounds.x !== display.bounds.x || this.display.bounds.y !== display.bounds.y);
        if (changed) {
            plog("display changed, rebuilding windows");
            this.stopWindows();
        }
        this.display = display;
        // The overlay and the vision window live and die together; never keep one without the other.
        if ((this.vision && !this.overlay) || (!this.vision && this.overlay))
            this.stopWindows();
        if (!this.vision)
            this.startWindows();
        if (this.book && Date.now() - this.book.at >= PRICE_TTL_MS && !this.bookPromise) {
            void this.ensureBook().then((book) => {
                if (book && this.vision && !this.vision.isDestroyed())
                    this.vision.webContents.send("badges:prices", { rates: book.rates, prices: book.items.map((item) => [item.id, item.divine]) });
            });
        }
    }
    preferences() {
        return {
            preload: (0, node_path_1.join)(__dirname, "..", "badges-preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            backgroundThrottling: false
        };
    }
    startWindows() {
        // Exactly one pair of windows at any time: clear leftovers before creating new ones.
        this.stopWindows();
        const dist = (0, node_path_1.join)(__dirname, "..", "..", "..", "dist");
        const bounds = this.display.bounds;
        const protect = !existsSync(userFile("price-badges-no-protect.flag"));
        const overlay = new electron_1.BrowserWindow({
            x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
            frame: false, transparent: true, resizable: false, movable: false, focusable: false,
            skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true, type: "toolbar",
            backgroundColor: "#00000000", webPreferences: this.preferences()
        });
        this.overlay = overlay;
        // Windows may clamp a new window to the work area; the badges need the whole display.
        overlay.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
        overlay.setIgnoreMouseEvents(true);
        // setIgnoreMouseEvents makes the window WS_EX_LAYERED without ever setting its layered alpha,
        // and Windows then leaves it off the screen. An opacity below 1 sets that alpha
        // (SetLayeredWindowAttributes), the same thing that keeps the main toolbar visible.
        overlay.setOpacity(BADGE_OPACITY);
        overlay.setAlwaysOnTop(true, "screen-saver");
        overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        // Keep the badges out of our own screen capture (WDA_EXCLUDEFROMCAPTURE on Windows 10 2004+).
        if (protect)
            overlay.setContentProtection(true);
        // Re-apply after protection: some Windows builds reset layered attributes on that call.
        overlay.setOpacity(BADGE_OPACITY);
        overlay.setSkipTaskbar(true);
        overlay.setMenuBarVisibility(false);
        overlay.on("closed", () => {
            if (this.overlay === overlay) {
                this.overlay = null;
                plog("overlay window closed unexpectedly");
                this.stopWindows();
            }
        });
        // The page may finish loading after the first result; always replay the latest cells once it is ready.
        overlay.webContents.on("did-finish-load", () => {
            plog("overlay page loaded");
            if (this.latest && !overlay.isDestroyed())
                overlay.webContents.send("badges:show", this.latest);
        });
        overlay.webContents.on("did-fail-load", (_e, code, text) => plog("overlay page failed to load: " + code + " " + text));
        overlay.webContents.on("render-process-gone", (_e, details) => { plog("overlay renderer gone: " + (details && details.reason)); this.stopWindows(); });
        overlay.webContents.on("preload-error", (_e, _path, error) => plog("overlay preload error: " + (error && error.message)));
        void overlay.loadFile((0, node_path_1.join)(dist, "badges-overlay.html"));
        const vision = new electron_1.BrowserWindow({
            width: 320, height: 200, show: false, skipTaskbar: true, focusable: false, type: "toolbar", paintWhenInitiallyHidden: true,
            webPreferences: this.preferences()
        });
        this.vision = vision;
        vision.on("closed", () => {
            if (this.vision === vision) {
                this.vision = null;
                plog("vision window closed unexpectedly");
                this.stopWindows();
            }
        });
        vision.webContents.on("render-process-gone", (_e, details) => { plog("vision renderer gone: " + (details && details.reason)); this.stopWindows(); });
        for (const win of [overlay, vision]) {
            win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
            win.webContents.on("will-navigate", (event) => event.preventDefault());
        }
        void vision.loadFile((0, node_path_1.join)(dist, "badges-vision.html"));
        this.status = { state: "starting", panels: [], cells: 0, ms: 0 };
        this.latest = null;
        plog("windows started on display " + this.display.id + " bounds " + JSON.stringify(bounds) + " scale " + this.display.scaleFactor + " protect=" + protect + " opacity=" + overlay.getOpacity());
    }
    stopWindows() {
        for (const key of ["vision", "overlay"]) {
            const win = this[key];
            this[key] = null;
            if (win && !win.isDestroyed())
                win.destroy();
        }
        this.lastShown = false;
        this.latest = null;
        this.latestHasCells = false;
        if (this.hideTimer) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
    }
    // Put the overlay on top of the game at the full display size. Called when cells appear and
    // then re-checked while they stay, because a game can take the top of the z-order back.
    raiseOverlay(win) {
        const b = this.display.bounds;
        const cur = win.getBounds();
        if (cur.x !== b.x || cur.y !== b.y || cur.width !== b.width || cur.height !== b.height)
            win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        win.setOpacity(BADGE_OPACITY);
        win.setAlwaysOnTop(true, "screen-saver");
        win.moveTop();
        this.lastAssert = Date.now();
    }
    showCells(payload) {
        const win = this.overlay;
        if (!win || win.isDestroyed())
            return;
        const cells = payload.cells || [];
        const message = { width: payload.width, height: payload.height, cells };
        this.latestHasCells = cells.length > 0;
        if (cells.length)
            this.latest = message;
        win.webContents.send("badges:show", message);
        const now = Date.now();
        if (cells.length) {
            this.emptySince = 0;
            // Trust the window, not our own flag: Windows can hide or bury it without telling us.
            if (!this.lastShown || !win.isVisible()) {
                win.showInactive();
                this.raiseOverlay(win);
                this.lastShown = true;
                plog("badges shown: " + cells.length + " cells, frame " + payload.width + "x" + payload.height + ", visible=" + win.isVisible());
                setTimeout(() => this.selfCheck(win), 1200);
            }
            else if (now - this.lastAssert > 1500) {
                this.raiseOverlay(win);
            }
        }
        else if (this.lastShown && !this.hideTimer) {
            // Hide after a short run of empty frames, so one flickering frame does not blink the badges.
            this.hideTimer = setTimeout(() => {
                this.hideTimer = null;
                if (this.overlay === win && !win.isDestroyed() && this.lastShown && !this.latestHasCells) {
                    win.hide();
                    this.lastShown = false;
                    plog("badges hidden");
                }
            }, 1200);
        }
    }
    // One-off proof that the overlay really painted: the page has badge nodes and the compositor produced pixels.
    async selfCheck(win) {
        try {
            if (win.isDestroyed() || !this.lastShown)
                return;
            const nodes = await win.webContents.executeJavaScript("[...document.querySelectorAll('.badge')].filter(function (n) { return n.style.display === 'block'; }).length");
            const image = await win.webContents.capturePage();
            const bitmap = image.toBitmap();
            let painted = 0;
            for (let i = 3; i < bitmap.length; i += 4)
                if (bitmap[i] > 0)
                    painted++;
            plog("self-check: visible=" + win.isVisible() + " badgeNodes=" + nodes + " paintedPixels=" + painted + " bounds=" + JSON.stringify(win.getBounds()));
        }
        catch (error) {
            plog("self-check failed: " + (error && error.message));
        }
    }
    stop() {
        clearInterval(this.timer);
        if (this.test)
            this.test.stop();
        this.stopWindows();
    }
}
function startPriceBadges(host) {
    return new PriceBadges(host);
}
