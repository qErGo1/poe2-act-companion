"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runCreateOverlayWindow = runCreateOverlayWindow;
exports.runGetConfiguredHotkeys = runGetConfiguredHotkeys;
exports.runRegisterGlobalHotkeys = runRegisterGlobalHotkeys;
exports.runGetLocalInputAccelerator = runGetLocalInputAccelerator;
exports.runAttachManualHotkeys = runAttachManualHotkeys;
exports.runToggleSettingsWindow = runToggleSettingsWindow;
exports.runOpenSettingsWindow = runOpenSettingsWindow;
exports.runToggleCompanionWindow = runToggleCompanionWindow;
exports.runOpenCompanionWindow = runOpenCompanionWindow;
exports.runOpenInfoWindow = runOpenInfoWindow;
exports.runOpenCommunityWindow = runOpenCommunityWindow;
exports.runOpenSupportWindow = runOpenSupportWindow;
exports.runOpenToolsWindow = runOpenToolsWindow;
exports.runOpenToolWindow = runOpenToolWindow;
exports.runCloseToolWindow = runCloseToolWindow;
exports.runDismissFilterNotice = runDismissFilterNotice;
exports.runScheduleFilterCheck = runScheduleFilterCheck;
exports.runOpenReportIssueWindow = runOpenReportIssueWindow;
exports.runCreateTray = runCreateTray;
exports.runGetHotkeyTrayLabel = runGetHotkeyTrayLabel;
exports.runRefreshTrayMenu = runRefreshTrayMenu;
exports.runAppendDevSampleLine = runAppendDevSampleLine;
exports.runShowOverlayInactive = runShowOverlayInactive;
exports.runShowOverlay = runShowOverlay;
exports.runSetOverlayMode = runSetOverlayMode;
exports.runToggleOverlayMode = runToggleOverlayMode;
exports.runLoadWindowPage = runLoadWindowPage;
exports.runGetStartupOverlayMode = runGetStartupOverlayMode;
const promises_1 = require("node:fs/promises");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const electron_1 = require("electron");
const runtime_paths_1 = require("./services/runtime-paths");
const defaults_1 = require("../shared/defaults");
const app_icons_1 = require("./app-icons");
const hotkey_utils_1 = require("./hotkey-utils");
const app_environment_1 = require("./app-environment");
const window_security_1 = require("./window-security");
const settings_window_resize_1 = require("../shared/settings-window-resize");
function showWindowWhenReady(window, options = {}) {
    const targetWindow = window;
    if (!targetWindow || targetWindow.isDestroyed()) {
        return;
    }
    let didShow = false;
    const show = () => {
        if (didShow || targetWindow.isDestroyed()) {
            return;
        }
        didShow = true;
        if (targetWindow.isMinimized()) {
            targetWindow.restore();
        }
        targetWindow.show();
        if (options.focus !== false) {
            targetWindow.focus();
        }
        options.afterShow?.();
    };
    const finishLoad = () => {
        targetWindow.webContents.off('did-finish-load', finishLoad);
        targetWindow.webContents.off('did-fail-load', finishLoad);
        setTimeout(show, 16);
    };
    if (targetWindow.webContents.isLoading()) {
        targetWindow.webContents.once('did-finish-load', finishLoad);
        targetWindow.webContents.once('did-fail-load', finishLoad);
        return;
    }
    show();
}
function runCreateOverlayWindow() {
    const bounds = this.getOverlayBoundsForMode(this.overlayMode);
    const minimumSize = this.getOverlayMinimumSize(this.overlayMode);
    this.lastOverlayKnownBounds = bounds;
    this.logOverlayBoundsEvent('info', {
        phase: 'window-create',
        source: 'restoreBounds',
        from: null,
        to: bounds
    });
    this.overlayWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        ...bounds,
        frame: false,
        transparent: true,
        // Native resize is unstable with transparent frameless Electron windows on high-DPI
        // and Linux compositors. The app uses its own resize grip via setBounds instead.
        resizable: false,
        minWidth: minimumSize.width,
        minHeight: minimumSize.height,
        show: false,
        alwaysOnTop: true,
        skipTaskbar: false,
        // Keep the overlay focusable so local buttons and fallback hotkeys still work.
        // Showing is done through showInactive(), so the game should not lose focus on expand/show.
        focusable: true,
        hasShadow: false,
        backgroundColor: '#00000000',
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.overlayWindow);
    this.attachManualHotkeys(this.overlayWindow);
    this.overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    this.overlayWindow.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true
    });
    this.overlayWindow.setOpacity(this.config.overlayOpacity);
    this.overlayWindow.setMenuBarVisibility(false);
    this.overlayWindow.setFocusable(true);
    this.overlayWindow.on('close', (event) => {
        this.persistOverlayBoundsImmediately();
        if (this.isClosingOverlayWindow) {
            return;
        }
        if (!this.isQuitting) {
            event.preventDefault();
            this.overlayWindow?.hide();
        }
    });
    this.overlayWindow.on('closed', () => {
        this.overlayWindow = null;
        this.isClosingOverlayWindow = false;
        this.overlayDragInProgress = false;
        this.overlayDragBounds = null;
        this.lastOverlayKnownBounds = null;
        this.overlayBoundsSourceHint = null;
    });
    this.overlayWindow.on('move', () => {
        this.handleOverlayWindowBoundsEvent('move');
        this.persistOverlayBounds();
    });
    this.overlayWindow.on('resize', () => {
        this.handleOverlayWindowBoundsEvent('resize');
        this.persistOverlayBounds();
    });
    void this.loadWindowPage(this.overlayWindow, 'overlay');
    this.overlayWindow.once('ready-to-show', () => {
        this.showOverlayInactive();
    });
}
function runGetConfiguredHotkeys() {
    return {
        markChecklistDone: (0, hotkey_utils_1.formatConfiguredHotkey)(this.config.hotkeys.markChecklistDone, defaults_1.DEFAULT_HOTKEYS.markChecklistDone),
        undoChecklistMark: (0, hotkey_utils_1.formatConfiguredHotkey)(this.config.hotkeys.undoChecklistMark, defaults_1.DEFAULT_HOTKEYS.undoChecklistMark),
        toggleTimerPause: (0, hotkey_utils_1.formatConfiguredHotkey)(this.config.hotkeys.toggleTimerPause, defaults_1.DEFAULT_HOTKEYS.toggleTimerPause),
        openCompanion: (0, hotkey_utils_1.formatConfiguredHotkey)(this.config.hotkeys.openCompanion, defaults_1.DEFAULT_HOTKEYS.openCompanion),
        toggleOverlayMode: (0, hotkey_utils_1.formatConfiguredHotkey)(this.config.hotkeys.toggleOverlayMode, defaults_1.DEFAULT_HOTKEYS.toggleOverlayMode)
    };
}
function runRegisterGlobalHotkeys() {
    electron_1.globalShortcut.unregisterAll();
    this.registeredGlobalHotkeys.clear();
    this.globalHotkeysRegistered = false;
    const hotkeys = this.getConfiguredHotkeys();
    const shortcuts = [
        ...(this.config.manualHotkeysEnabled ? [
            ['markChecklistDone', hotkeys.markChecklistDone, () => this.markCurrentChecklistItemDone()],
            ['undoChecklistMark', hotkeys.undoChecklistMark, () => this.undoLastChecklistMark()]
        ] : []),
        [
            'toggleTimerPause',
            hotkeys.toggleTimerPause,
            () => {
                if (this.config.runTimer.status === 'running') {
                    this.pauseRunTimer();
                }
                else if (this.config.runTimer.status === 'paused') {
                    this.resumeRunTimer();
                }
            }
        ],
        ['openCompanion', hotkeys.openCompanion, () => this.toggleCompanionWindow()],
        ['toggleOverlayMode', hotkeys.toggleOverlayMode, () => this.toggleOverlayMode()]
    ];
    const usedAccelerators = new Map();
    for (const [action, accelerator, handler] of shortcuts) {
        const normalized = (0, hotkey_utils_1.normalizeHotkeyAccelerator)(accelerator);
        if (!normalized) {
            console.warn(`[Hotkeys] Invalid shortcut for ${action}: ${accelerator}`);
            continue;
        }
        const duplicateAction = usedAccelerators.get(normalized);
        if (duplicateAction) {
            console.warn(`[Hotkeys] Duplicate shortcut ${normalized} for ${action} and ${duplicateAction}. Skipping ${action}.`);
            continue;
        }
        usedAccelerators.set(normalized, action);
        const registered = electron_1.globalShortcut.register(normalized, () => {
            if (this.isQuitting) {
                return;
            }
            handler();
        });
        if (!registered) {
            console.warn(`[Hotkeys] Failed to register global shortcut ${normalized} (${hotkey_utils_1.HOTKEY_ACTION_LABELS[action]}). Local fallback will work when overlay is focused.`);
            continue;
        }
        this.registeredGlobalHotkeys.add(normalized);
    }
    const toolsShortcut = 'CommandOrControl+Shift+P';
    if (!usedAccelerators.has(toolsShortcut) && electron_1.globalShortcut.register(toolsShortcut, () => {
        if (!this.isQuitting) this.openToolWindow('prices');
    })) {
        this.registeredGlobalHotkeys.add(toolsShortcut);
    }
    this.priceCheck?.reRegister?.();
    this.globalHotkeysRegistered = this.registeredGlobalHotkeys.size > 0;
    this.refreshTrayMenu();
}
function runGetLocalInputAccelerator(input) {
    const key = String(input.key ?? '').trim();
    if (!key) {
        return null;
    }
    const parts = [];
    if (input.control || input.meta) {
        parts.push('Ctrl');
    }
    if (input.alt) {
        parts.push('Alt');
    }
    if (input.shift) {
        parts.push('Shift');
    }
    const upperKey = key.length === 1 ? key.toUpperCase() : key.toUpperCase();
    parts.push(upperKey === ' ' ? 'Space' : upperKey);
    return (0, hotkey_utils_1.normalizeHotkeyAccelerator)(parts.join('+'));
}
function runAttachManualHotkeys(window) {
    window.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown') {
            return;
        }
        const inputAccelerator = this.getLocalInputAccelerator(input);
        if (!inputAccelerator || this.registeredGlobalHotkeys.has(inputAccelerator)) {
            return;
        }
        const hotkeys = this.getConfiguredHotkeys();
        const matches = (value) => (0, hotkey_utils_1.normalizeHotkeyAccelerator)(value) === inputAccelerator;
        if (this.config.manualHotkeysEnabled && matches(hotkeys.markChecklistDone)) {
            event.preventDefault();
            this.markCurrentChecklistItemDone();
            return;
        }
        if (this.config.manualHotkeysEnabled && matches(hotkeys.undoChecklistMark)) {
            event.preventDefault();
            this.undoLastChecklistMark();
            return;
        }
        if (matches(hotkeys.openCompanion)) {
            event.preventDefault();
            this.toggleCompanionWindow();
            return;
        }
        if (matches(hotkeys.toggleOverlayMode)) {
            event.preventDefault();
            this.toggleOverlayMode();
            return;
        }
        if (matches(hotkeys.toggleTimerPause)) {
            event.preventDefault();
            if (this.config.runTimer.status === 'running') {
                this.pauseRunTimer();
            }
            else if (this.config.runTimer.status === 'paused') {
                this.resumeRunTimer();
            }
            return;
        }
    });
}
function runToggleSettingsWindow() {
    if (this.settingsWindow && !this.settingsWindow.isDestroyed()) {
        if (this.settingsWindow.isVisible()) {
            this.settingsWindow.hide();
            return;
        }
        showWindowWhenReady(this.settingsWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.openSettingsWindow();
}
function runOpenSettingsWindow() {
    if (this.settingsWindow) {
        showWindowWhenReady(this.settingsWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    const settingsWindowInitialSize = (0, settings_window_resize_1.getSettingsWindowInitialSize)(electron_1.screen.getPrimaryDisplay().workArea);
    this.settingsWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        ...settingsWindowInitialSize,
        minWidth: settings_window_resize_1.SETTINGS_WINDOW_MINIMUM_SIZE.width,
        minHeight: settings_window_resize_1.SETTINGS_WINDOW_MINIMUM_SIZE.height,
        center: true,
        frame: false,
        resizable: true,
        titleBarStyle: 'hidden',
        transparent: true,
        hasShadow: true,
        backgroundColor: '#00000000',
        show: false,
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.settingsWindow);
    this.attachManualHotkeys(this.settingsWindow);
    this.settingsWindow.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            this.settingsWindow?.hide();
        }
    });
    this.settingsWindow.on('closed', () => {
        this.settingsWindow = null;
    });
    void this.loadWindowPage(this.settingsWindow, 'settings');
    this.settingsWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.settingsWindow, { afterShow: () => this.broadcastState() });
    });
}
function runToggleCompanionWindow() {
    if (this.companionWindow && !this.companionWindow.isDestroyed()) {
        if (this.companionWindow.isVisible()) {
            this.persistCompanionBoundsImmediately();
            this.companionWindow.hide();
            return;
        }
        showWindowWhenReady(this.companionWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.openCompanionWindow();
}
function runOpenCompanionWindow() {
    if (this.companionWindow) {
        showWindowWhenReady(this.companionWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    const bounds = this.getCompanionBounds();
    this.companionWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        ...bounds,
        minWidth: 720,
        minHeight: 520,
        resizable: true,
        show: false,
        autoHideMenuBar: true,
        backgroundColor: '#0f151d',
        alwaysOnTop: this.config.companionAlwaysOnTop,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.companionWindow);
    this.attachManualHotkeys(this.companionWindow);
    this.companionWindow.on('close', (event) => {
        this.persistCompanionBoundsImmediately();
        if (!this.isQuitting) {
            event.preventDefault();
            this.companionWindow?.hide();
        }
    });
    this.companionWindow.on('closed', () => {
        this.companionWindow = null;
    });
    this.companionWindow.on('move', () => {
        this.persistCompanionBounds();
    });
    this.companionWindow.on('resize', () => {
        this.persistCompanionBounds();
    });
    void this.loadWindowPage(this.companionWindow, 'companion');
    this.companionWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.companionWindow, { focus: false, afterShow: () => this.broadcastState() });
    });
}
function runOpenInfoWindow() {
    if (this.infoWindow) {
        showWindowWhenReady(this.infoWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.infoWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        width: 760,
        height: 760,
        minWidth: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.info.width,
        minHeight: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.info.height,
        center: true,
        frame: false,
        resizable: true,
        titleBarStyle: 'hidden',
        transparent: true,
        hasShadow: true,
        backgroundColor: '#00000000',
        show: false,
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.infoWindow);
    this.attachManualHotkeys(this.infoWindow);
    this.infoWindow.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            this.infoWindow?.hide();
        }
    });
    this.infoWindow.on('closed', () => {
        this.infoWindow = null;
    });
    void this.loadWindowPage(this.infoWindow, 'info');
    this.infoWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.infoWindow, { focus: false, afterShow: () => this.broadcastState() });
    });
}
function runOpenCommunityWindow() {
    if (this.communityWindow) {
        showWindowWhenReady(this.communityWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.communityWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        width: 760,
        height: 680,
        minWidth: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.community.width,
        minHeight: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.community.height,
        center: true,
        frame: false,
        resizable: true,
        titleBarStyle: 'hidden',
        transparent: true,
        hasShadow: true,
        backgroundColor: '#00000000',
        show: false,
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.communityWindow);
    this.attachManualHotkeys(this.communityWindow);
    this.communityWindow.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            this.communityWindow?.hide();
        }
    });
    this.communityWindow.on('closed', () => {
        this.communityWindow = null;
    });
    void this.loadWindowPage(this.communityWindow, 'community');
    this.communityWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.communityWindow, { afterShow: () => this.broadcastState() });
    });
}
function runOpenSupportWindow() {
    if (this.supportWindow) {
        showWindowWhenReady(this.supportWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.supportWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        width: 760,
        height: 700,
        minWidth: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.support.width,
        minHeight: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.support.height,
        center: true,
        frame: false,
        resizable: true,
        titleBarStyle: 'hidden',
        transparent: true,
        hasShadow: true,
        backgroundColor: '#00000000',
        show: false,
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.supportWindow);
    this.attachManualHotkeys(this.supportWindow);
    this.supportWindow.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            this.supportWindow?.hide();
        }
    });
    this.supportWindow.on('closed', () => {
        this.supportWindow = null;
    });
    void this.loadWindowPage(this.supportWindow, 'support');
    this.supportWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.supportWindow, { afterShow: () => this.broadcastState() });
    });
}
function runOpenReportIssueWindow() {
    if (this.reportWindow) {
        showWindowWhenReady(this.reportWindow, { afterShow: () => this.broadcastState() });
        return;
    }
    this.reportWindow = new electron_1.BrowserWindow({
        icon: (0, app_icons_1.createAppIcon)(),
        width: 820,
        height: 780,
        minWidth: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.report.width,
        minHeight: settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.report.height,
        center: true,
        frame: false,
        resizable: true,
        titleBarStyle: 'hidden',
        transparent: true,
        hasShadow: true,
        backgroundColor: '#00000000',
        show: false,
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    (0, window_security_1.attachWindowNavigationGuards)(this.reportWindow);
    this.attachManualHotkeys(this.reportWindow);
    this.reportWindow.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            this.reportWindow?.hide();
        }
    });
    this.reportWindow.on('closed', () => {
        this.reportWindow = null;
    });
    void this.loadWindowPage(this.reportWindow, 'report');
    this.reportWindow.once('ready-to-show', () => {
        showWindowWhenReady(this.reportWindow, { afterShow: () => this.broadcastState() });
    });
}


const TOOL_WINDOWS = {
    compass: { width: 340, height: 214 },
    lap: { width: 210, height: 96 },
    rate: { width: 230, height: 124 },
    prices: { width: 340, height: 176 },
    pile: { width: 300, height: 200 },
    drift: { width: 400, height: 470 },
    filter: { width: 280, height: 128 },
    picker: { width: 720, height: 520 }
};
function toolWindowMap() {
    if (!this.toolWindows) this.toolWindows = {};
    if (!this.toolBounds) this.toolBounds = {};
    return this.toolWindows;
}
function runOpenToolsWindow() {
    runOpenToolWindow.call(this, 'compass');
}
function runOpenToolWindow(id) {
    const spec = TOOL_WINDOWS[id];
    if (!spec) return;
    const windows = toolWindowMap.call(this);
    const existing = windows[id];
    if (existing && !existing.isDestroyed()) {
        if (existing.isVisible()) {
            existing.hide();
            return;
        }
        existing.setAlwaysOnTop(true, 'screen-saver');
        existing.showInactive();
        existing.setSkipTaskbar(true);
        return;
    }
    const display = electron_1.screen.getPrimaryDisplay().workArea;
    const index = Object.keys(TOOL_WINDOWS).indexOf(id);
    const saved = this.toolBounds[id];
    const win = new electron_1.BrowserWindow({
        x: saved?.x ?? display.x + display.width - spec.width - 28,
        y: saved?.y ?? display.y + 72 + index * 28,
        width: spec.width,
        height: spec.height,
        frame: false,
        transparent: true,
        thickFrame: false,
        roundedCorners: false,
        resizable: false,
        show: false,
        skipTaskbar: true,
        type: 'toolbar',
        alwaysOnTop: true,
        focusable: true,
        hasShadow: false,
        backgroundColor: '#00000000',
        autoHideMenuBar: true,
        webPreferences: (0, window_security_1.getSecureWebPreferences)()
    });
    windows[id] = win;
    require("./window-taskbar").guardTaskbar(win);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    (0, window_security_1.attachWindowNavigationGuards)(win);
    win.on('move', () => {
        if (!win.isDestroyed()) this.toolBounds[id] = win.getBounds();
    });
    win.on('close', (event) => {
        if (!this.isQuitting) {
            event.preventDefault();
            win.hide();
        }
    });
    win.on('closed', () => {
        if (windows[id] === win) delete windows[id];
    });
    const page = (0, runtime_paths_1.resolveRuntimePath)('dist', 'tools.html');
    win.once('ready-to-show', () => {
        if (!win.isDestroyed()) win.setBackgroundColor('#00000000');
    });
    void win.loadFile(page, { search: `?tool=${encodeURIComponent(id)}` }).then(() => {
        if (!win.isDestroyed()) {
            win.setBackgroundColor('#00000000');
            win.showInactive();
        }
    });
}
function runCloseToolWindow(id) {
    const win = this.toolWindows?.[id];
    if (win && !win.isDestroyed()) win.hide();
}
function filterSeenPath() {
    return (0, node_path_1.join)(electron_1.app.getPath('userData'), 'filter-seen.txt');
}
function runDismissFilterNotice(tag) {
    this.pendingFilter = null;
    if (typeof tag === 'string' && tag) {
        try { (0, node_fs_1.writeFileSync)(filterSeenPath(), tag, 'utf8'); } catch { /* ignore */ }
    }
}
function runScheduleFilterCheck() {
    const check = async () => {
        try {
            const response = await fetch('https://api.github.com/repos/NeverSinkDev/NeverSink-Filter-for-PoE2/releases/latest', {
                headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'POE2ActCompanion' }
            });
            if (!response.ok) return;
            const body = await response.json();
            const tag = typeof body.tag_name === 'string' ? body.tag_name : '';
            if (!/^[\w.+-]{1,40}$/.test(tag)) return;
            let seen = '';
            try { seen = (0, node_fs_1.readFileSync)(filterSeenPath(), 'utf8').trim(); } catch { seen = ''; }
            if (tag === seen) return;
            this.pendingFilter = { tag, name: String(body.name || tag).slice(0, 140) };
            const existing = this.toolWindows?.filter;
            if (existing && !existing.isDestroyed()) {
                existing.showInactive();
                existing.webContents.reload();
                return;
            }
            runOpenToolWindow.call(this, 'filter');
        } catch { /* network is optional */ }
    };
    setTimeout(() => { void check(); }, 8000);
    this.filterTimer = setInterval(() => { void check(); }, 4 * 60 * 60 * 1000);
}
function runCreateTray() {
    this.tray = new electron_1.Tray((0, app_icons_1.createAppIcon)());
    this.tray.setToolTip(this.t('main.trayTooltip'));
    this.refreshTrayMenu();
    this.tray.on('double-click', () => {
        this.showOverlay();
    });
}
function runGetHotkeyTrayLabel() {
    const hotkeys = this.getConfiguredHotkeys();
    const segments = [];
    segments.push(`${hotkeys.toggleTimerPause} — ${this.t('main.hotkeysPause')}`);
    segments.push(`${hotkeys.openCompanion} — ${this.t('main.hotkeysCompanion')}`);
    segments.push(`${hotkeys.toggleOverlayMode} — ${this.t('main.hotkeysOverlayMode')}`);
    return `${this.t('main.hotkeysLabel')}: ${segments.join(', ')}`;
}
function runRefreshTrayMenu() {
    if (!this.tray) {
        return;
    }
    this.tray.setToolTip(this.t('main.trayTooltip'));
    const menu = electron_1.Menu.buildFromTemplate([
        {
            label: this.t('main.trayShowOverlay'),
            click: () => this.showOverlay()
        },
        {
            label: this.t('main.trayHideOverlay'),
            click: () => this.overlayWindow?.hide()
        },
        {
            label: this.t('main.trayOpenCompanion'),
            click: () => this.openCompanionWindow()
        },
        {
            label: 'Tools',
            submenu: [
                { label: 'Compass', click: () => this.openToolWindow('compass') },
                { label: 'Zone lap', click: () => this.openToolWindow('lap') },
                { label: 'Prices', click: () => this.openToolWindow('prices') },
                { label: 'Loot pile', click: () => this.openToolWindow('pile') },
                { label: 'Market adviser', click: () => this.openToolWindow('drift') }
            ]
        },
        ...(require('./services/stash-service').STASH_API_ENABLED ? [{
            label: 'Sign in to pathofexile.com',
            click: () => {
                const stash = require('./services/stash-service');
                void stash.signInOnly(electron_1.app).catch(() => { /* window closed */ });
            }
        }] : []),
        {
            label: this.t('main.traySettings'),
            click: () => this.openSettingsWindow()
        },
        { type: 'separator' },
        {
            label: this.getHotkeyTrayLabel(),
            enabled: false
        },
        {
            label: this.t('main.trayQuit'),
            click: () => {
                electron_1.app.quit();
            }
        }
    ]);
    this.tray.setContextMenu(menu);
}
async function runAppendDevSampleLine() {
    const targetPath = this.config.logFilePath ?? this.runtime.watchedLogPath;
    if (!targetPath) {
        return;
    }
    await (0, promises_1.appendFile)(targetPath, `${app_environment_1.DEV_SAMPLE_ZONE_LINE}\r\n`, 'utf8');
    await this.refreshLogFileInfo(targetPath);
    await this.logWatcher.checkNow();
    this.broadcastState();
}
function runShowOverlayInactive() {
    if (!this.overlayWindow || this.overlayWindow.isDestroyed()) {
        return;
    }
    // Show without activating the window. The overlay remains focusable for mouse buttons
    // and fallback local hotkeys, but showInactive() keeps the game focused on show/expand.
    this.overlayWindow.setFocusable(true);
    this.overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    this.overlayWindow.showInactive();
    this.broadcastState();
}
function runShowOverlay() {
    if (!this.overlayWindow || this.overlayWindow.isDestroyed()) {
        this.createOverlayWindow();
        return;
    }
    this.showOverlayInactive();
}
function runSetOverlayMode(mode) {
    if (mode !== 'full' && mode !== 'timer_only') {
        return;
    }
    if (this.overlayMode === mode && this.runtime.overlayMode === mode) {
        return;
    }
    const previousOverlayMode = this.overlayMode;
    const previousOverlayDensity = this.config.overlayDensity;
    const previousOverlayBounds = this.overlayWindow && !this.overlayWindow.isDestroyed()
        ? this.overlayWindow.getBounds()
        : null;
    if (previousOverlayBounds) {
        if (this.overlayBoundsTimer) {
            clearTimeout(this.overlayBoundsTimer);
            this.overlayBoundsTimer = null;
        }
        this.persistOverlayBoundsForState(previousOverlayMode, previousOverlayDensity, previousOverlayBounds);
    }
    this.overlayMode = mode;
    this.runtime.overlayMode = mode;
    this.config = this.configStore.updateSettings({
        mainOverlaySettings: {
            overlayMode: mode
        }
    });
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
        const minimumSize = this.getOverlayMinimumSize(mode);
        const targetModeBounds = this.getOverlayBoundsForMode(mode);
        const nextBounds = previousOverlayBounds
            ? this.normalizeOverlayBoundsForMode({
                ...targetModeBounds,
                x: previousOverlayBounds.x,
                y: previousOverlayBounds.y
            }, mode)
            : targetModeBounds;
        this.applyOverlayWindowBounds('modeSwitch', nextBounds, { minimumSize });
        this.overlayWindow.setFocusable(true);
        this.overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    }
    this.broadcastState();
}
function runToggleOverlayMode() {
    if (this.overlayMode === 'timer_only') {
        if (this.config.overlayDensity === 'compact') {
            this.config = this.configStore.updateSettings({
                overlayDensity: 'normal'
            });
        }
        this.setOverlayMode('full');
        return;
    }
    this.setOverlayMode('timer_only');
}
async function runLoadWindowPage(window, page) {
    const pageName = String(page);
    const pageSearch = `?page=${encodeURIComponent(pageName)}`;
    if (app_environment_1.isDev) {
        try {
            await window.loadURL(`${app_environment_1.devServerUrl}/${pageName}.html${pageSearch}`);
            if (this.config.realtimePriorityEnabled) {
                this.scheduleRealtimePriorityApply(true);
            }
            return;
        }
        catch {
            // If Vite is not running, fall back to built files.
        }
    }
    await window.loadFile((0, runtime_paths_1.resolveRuntimePath)('dist', `${pageName}.html`), { search: pageSearch });
    if (this.config.realtimePriorityEnabled) {
        this.scheduleRealtimePriorityApply(true);
    }
}
function runGetStartupOverlayMode() {
    return this.config.mainOverlaySettings.overlayTimerOnlyMode
        ? 'timer_only'
        : this.config.mainOverlaySettings.overlayMode;
}
//# sourceMappingURL=app-window-controller.js.map