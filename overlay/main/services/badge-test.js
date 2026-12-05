"use strict";
// Support-only test pattern for the price badge layer. Active only while
// price-badges-test.flag exists in the app data folder. It draws fake prices; it does not
// capture the screen and does not need the game.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startBadgeTest = startBadgeTest;
const electron_1 = require("electron");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const TEXTS = ["12c", "3ex", "<1 ex", "1.4 div", "45c", "7ex", "2 div", "0.6c", "18ex", "5c"];
function fakeCells(W, H) {
    const V = require((0, node_path_1.join)(__dirname, "..", "..", "..", "dist", "badge-vision.js"));
    const geo = V.panelGeometry(W, H);
    const cells = [];
    let k = 0;
    const grid = (g, every) => {
        for (let r = 0; r < g.rows; r++)
            for (let c = 0; c < g.cols; c++)
                if ((r * g.cols + c) % every === 0)
                    cells.push({ x: g.x + c * g.cell, y: g.y + r * g.cell, w: g.cell, h: g.cell, text: TEXTS[k++ % TEXTS.length] });
    };
    grid(geo.inventory, 2);
    grid(geo.stash, 3);
    // fixed obvious spots: corners and the middle of each edge, in cell size
    const s = geo.cell * 1.6;
    for (const [fx, fy] of [[0.06, 0.06], [0.5, 0.06], [0.94, 0.06], [0.06, 0.5], [0.94, 0.5], [0.06, 0.9], [0.5, 0.9], [0.94, 0.9]])
        cells.push({ x: fx * W - s / 2, y: fy * H - s / 2, w: s, h: s, text: TEXTS[k++ % TEXTS.length] });
    return cells;
}
function startBadgeTest(log) {
    const flag = (0, node_path_1.join)(electron_1.app.getPath("userData"), "price-badges-test.flag");
    let raw = "";
    try { raw = (0, node_fs_1.readFileSync)(flag, "utf8").toLowerCase(); } catch { return null; }
    const want = (v) => !raw.trim() || raw.includes(v);
    const display = electron_1.screen.getPrimaryDisplay();
    const b = display.bounds;
    const W = Math.round(display.size.width * display.scaleFactor), H = Math.round(display.size.height * display.scaleFactor);
    const page = (0, node_path_1.join)(__dirname, "..", "..", "..", "dist", "badges-overlay.html");
    const preload = (0, node_path_1.join)(__dirname, "..", "badges-preload.js");
    const prefs = () => ({ preload, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false });
    const protect = !(0, node_fs_1.existsSync)((0, node_path_1.join)(electron_1.app.getPath("userData"), "price-badges-no-protect.flag"));
    const wins = [];
    const open = (name, options, setup, payload) => {
        const win = new electron_1.BrowserWindow({ ...options, webPreferences: prefs() });
        setup(win);
        win.webContents.on("did-finish-load", () => {
            win.webContents.send("badges:show", payload);
            win.showInactive();
            win.setAlwaysOnTop(true, "screen-saver");
            win.moveTop();
            log("test window " + name + " shown: visible=" + win.isVisible() + " bounds=" + JSON.stringify(win.getBounds()) + " hwnd=" + (function (h) { return h.length >= 8 ? h.readBigUInt64LE(0).toString(16) : h.readUInt32LE(0).toString(16); })(win.getNativeWindowHandle()));
        });
        void win.loadFile(page);
        wins.push(win);
        return win;
    };
    const full = { x: b.x, y: b.y, width: b.width, height: b.height };
    // B first so it sits lowest: full size, NOT transparent, dimmed with window opacity.
    if (want("b"))
        open("B", { ...full, frame: false, transparent: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true, type: "toolbar", backgroundColor: "#203040" }, (w) => {
            w.setBounds(full); w.setIgnoreMouseEvents(true); w.setAlwaysOnTop(true, "screen-saver"); w.setOpacity(0.35);
        }, { width: W, height: H, cells: [], test: { label: "B  (solid window, dimmed)", color: "#00a2ff", lx: 50, ly: 85, font: 64, thick: 24, inset: 60 } });
    // C: the main toolbar's exact window options, full size.
    if (want("c"))
        open("C", { ...full, frame: false, transparent: true, resizable: false, show: false, alwaysOnTop: true, skipTaskbar: false, focusable: true, hasShadow: false, backgroundColor: "#00000000" }, (w) => {
            w.setBounds(full); w.setAlwaysOnTop(true, "screen-saver"); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); w.setOpacity(0.96); w.setIgnoreMouseEvents(true);
        }, { width: W, height: H, cells: [], test: { label: "C  (toolbar options)", color: "#ff00ff", lx: 50, ly: 22, font: 72, thick: 24, inset: 110 } });
    // MAIN: the real badge layer options with fake prices at inventory and stash cells.
    const badgeOptions = (rect) => ({ ...rect, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true, type: "toolbar", backgroundColor: "#00000000" });
    const badgeSetup = (rect) => (w) => {
        w.setBounds(rect); w.setIgnoreMouseEvents(true); w.setOpacity(0.99); w.setAlwaysOnTop(true, "screen-saver"); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        if (protect) w.setContentProtection(true);
        w.setOpacity(0.99);
        w.setSkipTaskbar(true);
    };
    if (want("main"))
        open("MAIN", badgeOptions(full), badgeSetup(full), { width: W, height: H, cells: fakeCells(W, H), test: { label: "MAIN  BADGE LAYER TEST", color: "#39ff14", lx: 50, ly: 40, font: 80, thick: 16, inset: 0 } });
    // D: the real badge options plus window opacity 0.99, which gives the layered window an alpha
    // (SetLayeredWindowAttributes) like the main toolbar has. Full size, label and border only.
    if (want("d"))
        open("D", badgeOptions(full), (w) => { badgeSetup(full)(w); w.setOpacity(0.99); }, { width: W, height: H, cells: [], test: { label: "D  (badge options + opacity)", color: "#ff7a00", lx: 50, ly: 71, font: 64, thick: 24, inset: 170 } });
    // E: like D, plus capture protection (left out of screenshots), the way 0.8.2 would ship.
    if (want("e"))
        open("E", badgeOptions(full), (w) => { badgeSetup(full)(w); w.setContentProtection(true); w.setOpacity(0.99); }, { width: W, height: H, cells: [], test: { label: "E  (D + hidden from screenshots)", color: "#00ffd0", lx: 50, ly: 31, font: 64, thick: 24, inset: 230 } });
    // A: same badge options, small window in the middle of the screen.
    const aw = 400, ah = 200;
    const small = { x: Math.round(b.x + (b.width - aw) / 2), y: Math.round(b.y + (b.height - ah) / 2) + 40, width: aw, height: ah };
    if (want("a"))
        open("A", badgeOptions(small), badgeSetup(small), { width: Math.round(aw * display.scaleFactor), height: Math.round(ah * display.scaleFactor), cells: [{ x: 20, y: 120, w: 100, h: 100, text: "12c" }, { x: 380, y: 120, w: 100, h: 100, text: "3ex" }], test: { label: "A", color: "#ffd000", lx: 50, ly: 40, font: 96, thick: 12, inset: 0 } });
    log("test pattern started: " + wins.length + " windows, protect=" + protect + ", flag='" + raw.trim() + "'");
    return { stop: () => { for (const w of wins) if (!w.isDestroyed()) w.destroy(); } };
}
