"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runRegisterIpc = runRegisterIpc;
const campaign_bonus_choice_1 = require("../shared/campaign-bonus-choice");
const promises_1 = require("node:fs/promises");
const electron_1 = require("electron");
const overlay_window_bounds_1 = require("./overlay-window-bounds");
const timer_diagnostics_log_1 = require("./timer-diagnostics-log");
const settings_window_resize_1 = require("../shared/settings-window-resize");
const app_environment_1 = require("./app-environment");
const debug_bundle_1 = require("./debug-bundle");
const debug_bundle_2 = require("../shared/debug-bundle");
const MAX_DEV_LOG_LINE_LENGTH = 4000;
const MAX_TIMER_DIAGNOSTICS_SOURCE_LENGTH = 160;
const MAX_TIMER_DIAGNOSTICS_STRING_LENGTH = 1000;
const TIMER_DIAGNOSTICS_EVENTS = new Set([
    'timer-diagnostics-enabled',
    'timer-visual-diagnostics-ready',
    'timer-arm',
    'timer-start',
    'timer-pause',
    'timer-resume',
    'timer-reset',
    'timer-finish',
    'timer-act-change',
    'timer-zone-change',
    'timer-tick-delay',
    'timer-display-jump',
    'timer-visual-update-delay',
    'timer-visual-display-jump',
    'timer-visual-elapsed-backwards',
    'timer-unexpected-state',
    'timer-renderer-mount',
    'timer-renderer-unmount',
    'overlay-render-scheduler-ready',
    'overlay-render-commit-delay',
    'overlay-render-frequency',
    'overlay-direct-composition-compat-enabled'
]);
const TIMER_DIAGNOSTICS_STRING_FIELDS = [
    'overlayMode',
    'zoneName',
    'previousDisplayedText',
    'nextDisplayedText',
    'timerStatus',
    'previousStatus',
    'nextStatus',
    'note',
    'component',
    'renderSource',
    'renderReason',
    'visibilityState'
];
const TIMER_DIAGNOSTICS_NUMBER_FIELDS = [
    'totalElapsedMs',
    'actElapsedMs',
    'expectedTickMs',
    'actualTickMs',
    'tickDelayMs',
    'lastRenderedElapsedMs',
    'currentElapsedMs',
    'displayDeltaMs',
    'wallClockDeltaMs',
    'previousDisplayedElapsedMs',
    'nextDisplayedElapsedMs',
    'renderDelayMs',
    'snapshotAgeMs',
    'snapshotReceivedCount',
    'snapshotCommitCount',
    'renderCommitCount',
    'rendererVisualTickCount',
    'lastSnapshotReceivedAtMs',
    'lastSnapshotCommittedAtMs',
    'lastRenderCommittedAtMs'
];
const TIMER_DIAGNOSTICS_BOOLEAN_FIELDS = [
    'isRunning',
    'isPaused',
    'documentHidden'
];
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function normalizeTimerDiagnosticsString(value, maxLength) {
    return typeof value === 'string'
        ? value.slice(0, maxLength)
        : null;
}
function normalizeTimerDiagnosticsPayload(value) {
    if (!isRecord(value)) {
        return null;
    }
    const event = value.event;
    const source = normalizeTimerDiagnosticsString(value.source, MAX_TIMER_DIAGNOSTICS_SOURCE_LENGTH);
    if (typeof event !== 'string' || !TIMER_DIAGNOSTICS_EVENTS.has(event) || source === null) {
        return null;
    }
    const payload = {
        event: event,
        source
    };
    for (const field of TIMER_DIAGNOSTICS_STRING_FIELDS) {
        const fieldValue = value[field];
        if (fieldValue === undefined) {
            continue;
        }
        if (fieldValue === null) {
            payload[field] = null;
            continue;
        }
        const normalizedValue = normalizeTimerDiagnosticsString(fieldValue, MAX_TIMER_DIAGNOSTICS_STRING_LENGTH);
        if (normalizedValue === null) {
            return null;
        }
        payload[field] = normalizedValue;
    }
    for (const field of TIMER_DIAGNOSTICS_NUMBER_FIELDS) {
        const fieldValue = value[field];
        if (fieldValue === undefined) {
            continue;
        }
        if (fieldValue === null) {
            payload[field] = null;
            continue;
        }
        if (typeof fieldValue !== 'number' || !Number.isFinite(fieldValue)) {
            return null;
        }
        payload[field] = fieldValue;
    }
    for (const field of TIMER_DIAGNOSTICS_BOOLEAN_FIELDS) {
        const fieldValue = value[field];
        if (fieldValue === undefined) {
            continue;
        }
        if (fieldValue === null || typeof fieldValue === 'boolean') {
            payload[field] = fieldValue;
            continue;
        }
        return null;
    }
    const act = value.act;
    if (act !== undefined) {
        if (act === null || act === 'interlude' || (typeof act === 'number' && Number.isFinite(act))) {
            payload.act = act;
        }
        else {
            return null;
        }
    }
    return payload;
}
function normalizeSettingsPatchInput(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value
        : {};
}
function isOverlayMode(value) {
    return value === 'full' || value === 'timer_only';
}
function normalizeOverlayModeSettingsPatch(patch) {
    const overlayMode = patch.mainOverlaySettings?.overlayMode;
    if (!patch.mainOverlaySettings || overlayMode === undefined || isOverlayMode(overlayMode)) {
        return patch;
    }
    const { overlayMode: _invalidOverlayMode, ...mainOverlaySettings } = patch.mainOverlaySettings;
    return {
        ...patch,
        mainOverlaySettings
    };
}
function finiteRoundedNumber(value, fallback) {
    const numberValue = Number(value);
    return Number.isFinite(numberValue)
        ? Math.round(numberValue)
        : fallback;
}
function normalizeDevLogLine(value) {
    if (typeof value !== 'string') {
        return null;
    }
    return value.slice(0, MAX_DEV_LOG_LINE_LENGTH).trim() || app_environment_1.DEV_SAMPLE_ZONE_LINE;
}
function runRegisterIpc() {
    electron_1.ipcMain.handle('app:get-snapshot', async () => this.getSnapshot());
    electron_1.ipcMain.handle('app:get-overlay-snapshot', async () => this.getOverlaySnapshot());
    electron_1.ipcMain.handle('app:get-ui-preferences-snapshot', async () => this.getUiPreferencesSnapshot());
    electron_1.ipcMain.handle('app:get-version', async () => electron_1.app.getVersion());
    electron_1.ipcMain.handle('app:get-debug-bundle-log-tail', async () => (0, debug_bundle_1.readRedactedDebugLogTail)(this.config.logFilePath ?? this.runtime.watchedLogPath));
    electron_1.ipcMain.handle('app:export-debug-bundle', async (_event, rawText) => {
        const text = (0, debug_bundle_2.normalizeDebugBundleExportText)(rawText);
        if (!text) {
            return false;
        }
        const owner = [
            this.reportWindow,
            this.settingsWindow,
            this.companionWindow,
            this.overlayWindow
        ].find((win) => Boolean(win && !win.isDestroyed()));
        const dialogOptions = {
            title: 'Export debug bundle',
            defaultPath: `poe2act-debug-bundle-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`,
            filters: [
                { name: 'Text', extensions: ['txt'] },
                { name: this.t('main.allFilesFilter'), extensions: ['*'] }
            ]
        };
        const result = owner
            ? await electron_1.dialog.showSaveDialog(owner, dialogOptions)
            : await electron_1.dialog.showSaveDialog(dialogOptions);
        if (result.canceled || !result.filePath) {
            return false;
        }
        await (0, promises_1.writeFile)(result.filePath, `${text}\n`, 'utf8');
        return true;
    });
    electron_1.ipcMain.handle('app:get-cached-update-check-result', async () => this.cachedUpdateCheckResult);
    electron_1.ipcMain.handle('app:get-startup-update-info', async () => this.startupUpdateInfo);
    electron_1.ipcMain.handle('app:check-for-updates', async () => this.checkForUpdates(true));
    electron_1.ipcMain.handle('app:auto-update-get-state', async () => this.autoUpdateService.getState());
    electron_1.ipcMain.handle('app:auto-update-check', async () => this.autoUpdateService.checkForUpdates());
    electron_1.ipcMain.handle('app:auto-update-download', async () => this.autoUpdateService.downloadUpdate());
    electron_1.ipcMain.handle('app:auto-update-install', async () => this.installAutoUpdate());
    electron_1.ipcMain.handle('timer:get-state', async () => this.config.runTimer);
    electron_1.ipcMain.handle('app:get-overlay-bounds', async () => {
        const targetWindow = this.overlayWindow;
        if (!targetWindow || targetWindow.isDestroyed()) {
            return null;
        }
        return targetWindow.getBounds();
    });
    electron_1.ipcMain.handle('close-confirm:stay', async () => {
        this.settleCloseConfirm('stay');
        return true;
    });
    electron_1.ipcMain.handle('close-confirm:close-and-save', async () => {
        this.settleCloseConfirm('close_and_save');
        return true;
    });
    electron_1.ipcMain.handle('app:choose-log-file', async () => {
        const owner = this.settingsWindow ?? this.overlayWindow;
        const dialogOptions = {
            title: this.t('main.chooseLogFileTitle'),
            properties: ['openFile'],
            filters: [
                { name: this.t('main.logFileFilter'), extensions: ['txt'] },
                { name: this.t('main.allFilesFilter'), extensions: ['*'] }
            ]
        };
        const result = owner
            ? await electron_1.dialog.showOpenDialog(owner, dialogOptions)
            : await electron_1.dialog.showOpenDialog(dialogOptions);
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        const selectedPath = result.filePaths[0] ?? null;
        if (selectedPath) {
            this.config = this.configStore.update({
                logFilePath: selectedPath,
                logFileSelectionMode: 'manual'
            });
            await this.startLogWatcher(selectedPath);
            this.broadcastState();
        }
        return selectedPath;
    });
    electron_1.ipcMain.handle('app:update-settings', async (_event, patch) => {
        patch = normalizeSettingsPatchInput(patch);
        patch = normalizeOverlayModeSettingsPatch(patch);
        const previousOverlayMode = this.overlayMode;
        const previousOverlayDensity = this.config.overlayDensity;
        const previousOverlayScale = this.config.overlayScale;
        const previousRealtimePriorityEnabled = this.config.realtimePriorityEnabled;
        const nextOverlayMode = patch.mainOverlaySettings?.overlayMode ?? previousOverlayMode;
        const nextOverlayDensity = patch.overlayDensity ?? previousOverlayDensity;
        const nextOverlayScale = patch.overlayScale ?? previousOverlayScale;
        const overlayLayoutChanged = nextOverlayMode !== previousOverlayMode || nextOverlayDensity !== previousOverlayDensity;
        const overlayConstraintsChanged = overlayLayoutChanged || nextOverlayScale !== previousOverlayScale;
        const previousOverlayBounds = overlayConstraintsChanged && this.overlayWindow && !this.overlayWindow.isDestroyed()
            ? this.overlayWindow.getBounds()
            : null;
        if (overlayLayoutChanged && previousOverlayBounds) {
            if (this.overlayBoundsTimer) {
                clearTimeout(this.overlayBoundsTimer);
                this.overlayBoundsTimer = null;
            }
            this.persistOverlayBoundsForState(previousOverlayMode, previousOverlayDensity, previousOverlayBounds);
        }
        this.config = this.configStore.updateSettings({
            ...patch,
            ...(patch.overlayOpacity !== undefined
                ? { overlayOpacity: (0, app_environment_1.clampOpacity)(patch.overlayOpacity) }
                : {})
        });
        if (patch.overlayOpacity !== undefined) {
            this.overlayWindow?.setOpacity(this.config.overlayOpacity);
        }
        if (patch.companionAlwaysOnTop !== undefined) {
            this.companionWindow?.setAlwaysOnTop(this.config.companionAlwaysOnTop);
        }
        if (patch.runTimerSettings !== undefined) {
            this.reconcileRunTimerState();
        }
        if (patch.realtimePriorityEnabled !== undefined &&
            this.config.realtimePriorityEnabled !== previousRealtimePriorityEnabled) {
            this.scheduleRealtimePriorityApply(this.config.realtimePriorityEnabled);
        }
        if (patch.hotkeys !== undefined || patch.manualHotkeysEnabled !== undefined) {
            this.registerGlobalHotkeys();
        }
        if (patch.mainOverlaySettings?.overlayMode) {
            this.overlayMode = patch.mainOverlaySettings.overlayMode;
            this.runtime.overlayMode = this.overlayMode;
        }
        if (overlayConstraintsChanged && this.overlayWindow && !this.overlayWindow.isDestroyed()) {
            const minimumSize = this.getOverlayMinimumSize(this.overlayMode, this.config.overlayDensity, this.config.overlayScale);
            const currentPositionBounds = previousOverlayBounds ?? this.overlayWindow.getBounds();
            const targetModeBounds = this.getOverlayBoundsForMode(this.overlayMode, this.config.overlayDensity);
            const nextBounds = this.normalizeOverlayBoundsForMode({
                ...targetModeBounds,
                x: currentPositionBounds.x,
                y: currentPositionBounds.y
            }, this.overlayMode, this.config.overlayDensity);
            this.applyOverlayWindowBounds('modeSwitch', nextBounds, { minimumSize });
        }
        this.refreshTrayMenu();
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:simulate-zone', async (_event, zoneSelector) => {
        const explicitGuide = this.guideService.findById(zoneSelector);
        const guide = explicitGuide ??
            this.guideService.findByZoneName(zoneSelector);
        if (guide) {
            this.setCurrentZone(guide.zone_ru, 'simulation', guide, guide.act, {
                preserveExplicitGuide: Boolean(explicitGuide)
            });
        }
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:reload-guide', async () => {
        this.loadGuide();
        this.rebindCurrentZoneAfterGuideReload();
        await this.logWatcher.seekToEnd();
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:reset-progress', async () => {
        this.clearRunTimerStartTimer();
        this.config = this.configStore.resetProgress();
        this.checklistHistory.length = 0;
        this.currentZone = {
            rawZoneName: null,
            guide: null,
            sceneKind: 'unknown',
            actHint: null
        };
        this.runtime.lastRawZoneName = null;
        this.runtime.lastMatchedZoneEn = null;
        this.runtime.lastMatchedZoneRu = null;
        this.runtime.lastMatchedGuideId = null;
        this.runtime.lastGameplayGuideId = null;
        this.runtime.lastGameplayZoneRu = null;
        this.runtime.lastGameplayAct = null;
        this.runtime.lastZoneSource = null;
        this.runtime.lastLevelUpDetectedAt = null;
        this.runtime.missedWarningZoneRu = null;
        this.runtime.missedWarningItems = [];
        this.runtime.endgameT15CompletionNotice = null;
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:reset-level-reminders', async () => {
        this.config = this.configStore.update({
            levelRemindersState: {
                shown: [],
                dismissed: [],
                activeLevelReminderId: null
            }
        });
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:set-campaign-bonus-done', async (_event, bonusId, done) => {
        this.setCampaignBonusDone(bonusId, done ? 'manual' : null, null);
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:set-campaign-bonus-choice', async (_event, bonusId, choice) => {
        if (bonusId !== campaign_bonus_choice_1.QIMAH_BONUS_ID || !(0, campaign_bonus_choice_1.isQimahChoice)(choice)) {
            throw new Error('Invalid permanent bonus choice');
        }
        const existing = this.config.campaignBonusProgress[bonusId];
        if (!existing) {
            throw new Error('Mark the permanent bonus as completed before selecting a boon');
        }
        this.config = this.configStore.update({
            campaignBonusProgress: {
                ...this.config.campaignBonusProgress,
                [bonusId]: { ...existing, selectedChoice: choice }
            }
        });
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:reset-campaign-bonuses', async () => {
        this.config = this.configStore.update({
            campaignBonusProgress: {}
        });
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:dismiss-active-level-reminder', async () => {
        const state = this.config.levelRemindersState ?? {
            shown: [],
            dismissed: [],
            activeLevelReminderId: null
        };
        const activeId = state.activeLevelReminderId;
        this.config = this.configStore.update({
            levelRemindersState: {
                shown: state.shown ?? [],
                dismissed: activeId
                    ? Array.from(new Set([...(state.dismissed ?? []), activeId]))
                    : state.dismissed ?? [],
                activeLevelReminderId: null
            }
        });
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:append-dev-log-line', async (_event, rawLine) => {
        if (!app_environment_1.isDev && !this.config.devPanelEnabled) {
            return this.getSnapshot();
        }
        const line = normalizeDevLogLine(rawLine);
        if (line === null) {
            return this.getSnapshot();
        }
        const targetPath = this.config.logFilePath ?? this.runtime.watchedLogPath;
        if (!targetPath) {
            return this.getSnapshot();
        }
        const payload = line.endsWith('\n') ? line : `${line}\r\n`;
        await (0, promises_1.appendFile)(targetPath, payload, 'utf8');
        await this.refreshLogFileInfo(targetPath);
        await this.logWatcher.checkNow();
        this.broadcastState();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:mark-current-checklist-item-done', async () => {
        this.markCurrentChecklistItemDone();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:undo-last-checklist-mark', async () => {
        this.undoLastChecklistMark();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:arm-run-timer', async () => {
        this.armRunTimer();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:start-run-timer', async () => {
        this.startRunTimerNow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:pause-run-timer', async () => {
        this.pauseRunTimer();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:resume-run-timer', async () => {
        this.resumeRunTimer();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:reset-run-timer', async () => {
        this.resetRunTimer();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:save-current-run', async (_event, label) => {
        this.saveCurrentRunToHistory(typeof label === 'string' ? label : null);
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:restore-saved-run', async (_event, runId) => {
        this.restoreSavedRun(String(runId ?? ''));
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:delete-saved-run', async (_event, runId) => {
        this.deleteSavedRun(String(runId ?? ''));
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:finish-run-timer', async () => {
        this.finishRunTimer();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:timer-diagnostics', async (_event, payload) => {
        if (!(0, timer_diagnostics_log_1.isTimerDiagnosticsEnabled)()) {
            return false;
        }
        const normalizedPayload = normalizeTimerDiagnosticsPayload(payload);
        if (!normalizedPayload) {
            return false;
        }
        return await this.timerDiagnosticsLog.write(this.buildTimerDiagnosticsRecord(normalizedPayload));
    });
    electron_1.ipcMain.handle('app:resize-overlay', async (_event, width, height) => {
        const targetWindow = this.overlayWindow;
        if (!targetWindow || targetWindow.isDestroyed()) {
            return false;
        }
        const currentBounds = targetWindow.getBounds();
        const nextBounds = this.normalizeOverlayBoundsForMode({
            x: currentBounds.x,
            y: currentBounds.y,
            width: Math.round(Number(width) || currentBounds.width),
            height: Math.round(Number(height) || currentBounds.height)
        }, this.overlayMode, this.config.overlayDensity);
        if ((0, overlay_window_bounds_1.areOverlayBoundsEqual)(currentBounds, nextBounds)) {
            return false;
        }
        this.applyOverlayWindowBounds('manualResize', nextBounds);
        const changed = this.persistOverlayBoundsForCurrentState(targetWindow.getBounds());
        if (changed) {
            this.broadcastState();
        }
        return true;
    });
    electron_1.ipcMain.handle('app:resize-settings-window', async (event, requestedBounds) => {
        const utilityWindows = [
            this.settingsWindow,
            this.infoWindow,
            this.communityWindow,
            this.supportWindow,
            this.reportWindow
        ].filter((window) => Boolean(window && !window.isDestroyed()));
        const targetWindow = event?.sender
            ? utilityWindows.find((window) => window.webContents === event.sender) ?? null
            : this.settingsWindow;
        if (!targetWindow || targetWindow.isDestroyed()) {
            return false;
        }
        const currentBounds = targetWindow.getBounds();
        const minimumSize = targetWindow === this.settingsWindow
            ? settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.settings
            : targetWindow === this.infoWindow
                ? settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.info
                : targetWindow === this.communityWindow
                    ? settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.community
                    : targetWindow === this.supportWindow
                        ? settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.support
                        : targetWindow === this.reportWindow
                            ? settings_window_resize_1.UTILITY_WINDOW_MINIMUM_SIZES.report
                            : settings_window_resize_1.SETTINGS_WINDOW_MINIMUM_SIZE;
        const display = electron_1.screen.getDisplayMatching(currentBounds);
        const nextBounds = (0, settings_window_resize_1.resolveSettingsWindowResizeBounds)({
            currentBounds,
            requestedBounds,
            workArea: display.workArea,
            minimumSize
        });
        if (nextBounds.x === currentBounds.x &&
            nextBounds.y === currentBounds.y &&
            nextBounds.width === currentBounds.width &&
            nextBounds.height === currentBounds.height) {
            return false;
        }
        // Transparent frameless windows can occasionally retain a stale native minimum
        // after growing. Reassert the real minimum before a shrink so Windows accepts it.
        targetWindow.setResizable(true);
        targetWindow.setMinimumSize(minimumSize.width, minimumSize.height);
        targetWindow.setBounds(nextBounds, false);
        let appliedBounds = targetWindow.getBounds();
        const sizeMismatch = appliedBounds.width !== nextBounds.width || appliedBounds.height !== nextBounds.height;
        const positionMismatch = appliedBounds.x !== nextBounds.x || appliedBounds.y !== nextBounds.y;
        if (sizeMismatch) {
            targetWindow.setSize(nextBounds.width, nextBounds.height, false);
        }
        if (positionMismatch) {
            targetWindow.setPosition(nextBounds.x, nextBounds.y, false);
        }
        appliedBounds = targetWindow.getBounds();
        return (appliedBounds.x !== currentBounds.x ||
            appliedBounds.y !== currentBounds.y ||
            appliedBounds.width !== currentBounds.width ||
            appliedBounds.height !== currentBounds.height);
    });
    electron_1.ipcMain.handle('app:set-overlay-auto-resize-suspended', async (_event, suspended) => {
        this.overlayAutoResizeSuspendedUntil = suspended
            ? Date.now() + 2500
            : Math.max(this.overlayAutoResizeSuspendedUntil, Date.now() + 500);
        return true;
    });
    electron_1.ipcMain.handle('app:set-overlay-drag-active', async (_event, active) => {
        const dragActive = Boolean(active);
        this.overlayDragInProgress = dragActive;
        if (dragActive && this.overlayWindow && !this.overlayWindow.isDestroyed()) {
            this.overlayDragBounds = this.overlayWindow.getBounds();
            this.lastOverlayKnownBounds = this.overlayDragBounds;
            this.overlayAutoResizeSuspendedUntil = Math.max(this.overlayAutoResizeSuspendedUntil, Date.now() + 1500);
            this.logOverlayBoundsEvent('info', {
                phase: 'drag-state',
                source: 'dragMove',
                active: true,
                bounds: this.overlayDragBounds
            });
            return true;
        }
        const finalBounds = this.overlayWindow && !this.overlayWindow.isDestroyed()
            ? this.overlayWindow.getBounds()
            : this.overlayDragBounds;
        this.overlayDragBounds = null;
        this.overlayAutoResizeSuspendedUntil = Math.max(this.overlayAutoResizeSuspendedUntil, Date.now() + 500);
        this.logOverlayBoundsEvent('info', {
            phase: 'drag-state',
            source: 'dragMove',
            active: false,
            bounds: finalBounds ?? null
        });
        if (finalBounds) {
            this.lastOverlayKnownBounds = finalBounds;
        }
        return true;
    });
    electron_1.ipcMain.handle('app:resize-overlay-height', async (_event, height, options = {}) => {
        const targetWindow = this.overlayWindow;
        if (!targetWindow || targetWindow.isDestroyed()) {
            return false;
        }
        const forceAutoHeight = Boolean(options?.force);
        const allowBelowMinimum = Boolean(options?.allowBelowMinimum);
        const currentBounds = targetWindow.getBounds();
        const requestedHeight = Math.round(Number(height) || currentBounds.height);
        const ignoreBecauseDragIsActive = this.overlayDragInProgress;
        const ignoreBecauseSuspended = !forceAutoHeight && (0, overlay_window_bounds_1.shouldIgnoreOverlayAutoHeight)({
            dragInProgress: false,
            suspendedUntil: this.overlayAutoResizeSuspendedUntil
        });
        if (ignoreBecauseDragIsActive || ignoreBecauseSuspended) {
            this.logOverlayBoundsEvent('info', {
                phase: 'auto-height-ignored',
                source: 'autoHeight',
                reason: ignoreBecauseDragIsActive ? 'dragActive' : 'suspended',
                requestedHeight,
                bounds: targetWindow.getBounds()
            });
            return false;
        }
        let nextBounds = this.normalizeOverlayBoundsForMode({
            ...currentBounds,
            height: requestedHeight
        }, this.overlayMode, this.config.overlayDensity);
        const minimumSize = this.getOverlayMinimumSize(this.overlayMode, this.config.overlayDensity, this.config.overlayScale);
        if (allowBelowMinimum &&
            this.overlayMode !== 'timer_only' &&
            requestedHeight < minimumSize.height) {
            const display = electron_1.screen.getDisplayMatching(currentBounds);
            const virtualArea = this.getOverlayVirtualWorkArea();
            const collapsedHeight = Math.min(Math.max(44, requestedHeight), Math.max(44, display.workArea.height - 16));
            const minVisibleHeight = this.getOverlayMinimumVisibleHeight(collapsedHeight);
            const minY = virtualArea.y;
            const maxY = virtualArea.y + virtualArea.height - minVisibleHeight;
            nextBounds = {
                ...nextBounds,
                y: Math.min(Math.max(nextBounds.y, minY), Math.max(minY, maxY)),
                height: collapsedHeight
            };
        }
        if ((0, overlay_window_bounds_1.areOverlayBoundsEqual)(currentBounds, nextBounds)) {
            return false;
        }
        this.applyOverlayWindowBounds('autoHeight', nextBounds);
        const changed = this.persistOverlayBoundsForCurrentState(targetWindow.getBounds());
        if (changed) {
            this.broadcastState();
        }
        return true;
    });
    electron_1.ipcMain.handle('app:set-overlay-position', async (_event, x, y) => {
        this.overlayAutoResizeSuspendedUntil = Math.max(this.overlayAutoResizeSuspendedUntil, Date.now() + 800);
        const targetWindow = this.overlayWindow;
        if (!targetWindow || targetWindow.isDestroyed()) {
            return false;
        }
        const currentBounds = targetWindow.getBounds();
        const nextX = finiteRoundedNumber(x, currentBounds.x);
        const nextY = finiteRoundedNumber(y, currentBounds.y);
        if (nextX === currentBounds.x && nextY === currentBounds.y) {
            return true;
        }
        this.applyOverlayWindowBounds('dragMove', {
            ...currentBounds,
            x: nextX,
            y: nextY
        });
        return true;
    });
    electron_1.ipcMain.handle('app:set-overlay-mode', async (_event, mode) => {
        if (!isOverlayMode(mode)) {
            return this.getSnapshot();
        }
        this.setOverlayMode(mode);
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:toggle-overlay-mode', async () => {
        this.toggleOverlayMode();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:close-overlay', async () => this.requestCloseOverlayWindow());
    electron_1.ipcMain.handle('app:open-companion-panel', async () => {
        this.openCompanionWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:request-run-reset-confirmation', async () => {
        this.openCompanionWindow();
        const sendResetRequest = () => {
            if (!this.companionWindow || this.companionWindow.isDestroyed()) {
                return;
            }
            this.companionWindow.show();
            this.companionWindow.focus();
            this.companionWindow.webContents.send('app:request-run-reset-confirmation');
        };
        if (this.companionWindow?.webContents.isLoading()) {
            this.companionWindow.webContents.once('did-finish-load', () => {
                setTimeout(sendResetRequest, 50);
            });
        }
        else {
            setTimeout(sendResetRequest, 50);
        }
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:toggle-companion-panel', async () => {
        this.toggleCompanionWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-settings', async () => {
        this.openSettingsWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:toggle-settings', async () => {
        this.toggleSettingsWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-info', async () => {
        this.openInfoWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-community', async () => {
        this.openCommunityWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-support', async () => {
        this.openSupportWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-tools', async () => {
        this.openToolWindow('compass');
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:translate-texts', async (_event, texts) => {
        const { translateDataText } = require('../i18n/data');
        const language = this.config?.appLanguage === 'en' ? 'en' : 'ru';
        return (Array.isArray(texts) ? texts.slice(0, 20) : []).map((text) => translateDataText(String(text ?? '').slice(0, 2000), language));
    });
    electron_1.ipcMain.handle('app:get-divine-rate', async () => {
        const now = Date.now();
        if (this.divineRateCache && now - this.divineRateCache.at < 10 * 60 * 1000) {
            return this.divineRateCache;
        }
        let league = this.divineRateCache?.league ?? 'Conquerors of Wraeclast';
        let chaosPerDivine = this.divineRateCache?.chaosPerDivine ?? null;
        let exaltedPerChaos = this.divineRateCache?.exaltedPerChaos ?? null;
        try {
            // Same detection and unit handling as the price badges: league from the badges' book (manual setting or
            // auto-detected); poe.ninja prices are divine before Conquerors of Wraeclast and exalted since.
            const state = await this.priceBadges?.publicState?.();
            if (state?.league)
                league = state.league;
            else {
                const index = await fetch('https://poe.ninja/poe2/api/data/index-state', { headers: { Accept: 'application/json' } }).then((response) => response.json());
                const rows = (index?.economyLeagues || []).filter((row) => row && !row.hardcore && !row.isPrivate && !/^(standard|hardcore|early access)$/i.test(row.name) && !/^hc\b/i.test(row.name));
                const found = (rows.find((row) => row.indexed) || rows[0])?.name;
                if (found)
                    league = found;
            }
            const url = new URL('https://poe.ninja/poe2/api/economy/exchange/current/overview');
            url.searchParams.set('league', league);
            url.searchParams.set('type', 'Currency');
            const page = await fetch(url, { headers: { Accept: 'application/json' } }).then((response) => response.json());
            const units = require('./services/ninja-units').currencyDivine(page);
            if (units.chaos > 0)
                chaosPerDivine = 1 / units.chaos;
            if (units.exalted > 0 && units.chaos > 0)
                exaltedPerChaos = units.chaos / units.exalted;
        }
        catch {
            /* keep the last value */
        }
        this.divineRateCache = { at: now, league, chaosPerDivine, exaltedPerChaos };
        return this.divineRateCache;
    });
    electron_1.ipcMain.handle('app:move-resize-overlay', async (_event, bounds) => {
        const targetWindow = this.overlayWindow;
        if (!targetWindow || targetWindow.isDestroyed() || !bounds)
            return false;
        const currentBounds = targetWindow.getBounds();
        const idle = this.gameRunning !== true || !this.liveZoneName;
        const width = Math.max(idle ? 260 : 300, Math.round(Number(bounds.width) || currentBounds.width));
        const height = Math.max(idle ? 78 : 160, Math.round(Number(bounds.height) || currentBounds.height));
        const display = electron_1.screen.getDisplayMatching(currentBounds);
        const area = display.workArea;
        const next = {
            x: Math.min(area.x + area.width - 80, Math.max(area.x - width + 80, Math.round(Number(bounds.x) || currentBounds.x))),
            y: Math.min(area.y + area.height - 40, Math.max(area.y, Math.round(Number(bounds.y) || currentBounds.y))),
            width: Math.min(area.width, width),
            height: Math.min(area.height - 16, height)
        };
        this.overlayAutoResizeSuspendedUntil = Math.max(this.overlayAutoResizeSuspendedUntil, Date.now() + 2000);
        targetWindow.setBounds(next);
        this.persistOverlayBoundsForCurrentState(targetWindow.getBounds());
        return true;
    });
    electron_1.ipcMain.handle('app:resize-tool', async (event, bounds) => {
        const win = electron_1.BrowserWindow.fromWebContents(event.sender);
        if (!win || win.isDestroyed() || !bounds)
            return false;
        const current = win.getBounds();
        const next = {
            x: Math.round(Number(bounds.x) || current.x),
            y: Math.round(Number(bounds.y) || current.y),
            width: Math.max(180, Math.round(Number(bounds.width) || current.width)),
            height: Math.max(90, Math.round(Number(bounds.height) || current.height))
        };
        win.setBounds(next);
        const tools = this.toolWindows || {};
        for (const id of Object.keys(tools)) {
            if (tools[id] === win)
                this.toolBounds[id] = next;
        }
        return true;
    });
    const stash_service_1 = require("./services/stash-service");
    electron_1.ipcMain.handle('app:stash-status', async () => (0, stash_service_1.publicStatus)(electron_1.app));
    electron_1.ipcMain.handle('app:stash-save', async (_event, session) => (0, stash_service_1.saveSessionId)(electron_1.app, session));
    electron_1.ipcMain.handle('app:stash-reset', async () => (0, stash_service_1.resetBaseline)(electron_1.app));
    electron_1.ipcMain.handle('app:stash-signin', async () => {
        try {
            return await (0, stash_service_1.signInAndScan)(electron_1.app);
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : "Could not read the stash." };
        }
    });
    electron_1.ipcMain.handle('app:poe-signin', async () => {
        try {
            return await (0, stash_service_1.signInOnly)(electron_1.app);
        }
        catch {
            return { ...(0, stash_service_1.publicStatus)(electron_1.app), cancelled: true };
        }
    });
    electron_1.ipcMain.handle('app:stash-scan', async () => {
        try {
            return await (0, stash_service_1.scanStash)(electron_1.app);
        }
        catch (error) {
            return { ok: false, message: error instanceof Error ? error.message : "Could not read the stash." };
        }
    });
    electron_1.ipcMain.handle('app:open-tool', async (_event, id) => {
        this.openToolWindow(id);
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:close-tool', async (_event, id) => {
        this.closeToolWindow(id);
        return true;
    });
    electron_1.ipcMain.handle('app:filter-notice', async () => {
        return this.pendingFilter || null;
    });
    electron_1.ipcMain.handle('app:filter-dismiss', async (_event, tag) => {
        this.dismissFilterNotice(tag);
        this.closeToolWindow('filter');
        return true;
    });
    electron_1.ipcMain.handle('app:open-report-issue', async () => {
        this.openReportIssueWindow();
        return this.getSnapshot();
    });
    electron_1.ipcMain.handle('app:open-update-download', async (_event, url) => {
        if (!(0, app_environment_1.isSafeExternalUrl)(url)) {
            return false;
        }
        if (typeof url === 'string' && url.includes('/qErGo1/poe2-act-companion/releases/download/') && url.toLowerCase().endsWith('.zip')) {
            const update_service_1 = require('./services/update-service');
            await update_service_1.applyZipUpdate(url);
            return true;
        }
        await electron_1.shell.openExternal(url);
        return true;
    });
    electron_1.ipcMain.handle('app:open-release-page', async (_event, url) => {
        if (!(0, app_environment_1.isSafeExternalUrl)(url)) {
            return false;
        }
        await electron_1.shell.openExternal(url);
        return true;
    });
    electron_1.ipcMain.handle('app:open-external', async (_event, url) => {
        if (!(0, app_environment_1.isSafeExternalUrl)(url)) {
            return false;
        }
        await electron_1.shell.openExternal(url);
        return true;
    });
}
//# sourceMappingURL=app-ipc-handlers.js.map