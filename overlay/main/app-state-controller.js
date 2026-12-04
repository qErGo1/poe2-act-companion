"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runClearMissedWarning = runClearMissedWarning;
exports.runSyncRuntimeZoneFields = runSyncRuntimeZoneFields;
exports.runUpdateZoneProgress = runUpdateZoneProgress;
exports.runGetZoneProgress = runGetZoneProgress;
exports.runMergeLikelyDoneKeywords = runMergeLikelyDoneKeywords;
exports.runMarkCurrentChecklistItemDone = runMarkCurrentChecklistItemDone;
exports.runUndoLastChecklistMark = runUndoLastChecklistMark;
exports.runSetLogStatus = runSetLogStatus;
exports.runGetSnapshot = runGetSnapshot;
exports.runGetOverlaySnapshot = runGetOverlaySnapshot;
exports.runGetUiPreferencesSnapshot = runGetUiPreferencesSnapshot;
exports.runClearBroadcastTimer = runClearBroadcastTimer;
exports.runFlushBroadcastState = runFlushBroadcastState;
exports.runBroadcastState = runBroadcastState;
exports.runWatchGameProcess = runWatchGameProcess;
const checklist_1 = require("../shared/checklist");
const app_environment_1 = require("./app-environment");
function runClearMissedWarning() {
    this.runtime.missedWarningZoneRu = null;
    this.runtime.missedWarningItems = [];
}
function runSyncRuntimeZoneFields(rawZoneName, guide) {
    this.runtime.lastRawZoneName = rawZoneName;
    this.runtime.lastMatchedZoneEn = guide?.zone_en ?? null;
    this.runtime.lastMatchedZoneRu = guide?.zone_ru ?? null;
    this.runtime.lastMatchedGuideId = guide?.id ?? null;
}
function runUpdateZoneProgress(guide) {
    if (!guide) {
        return;
    }
    const currentProgress = this.getZoneProgress(guide.id);
    this.config = this.configStore.update({
        zoneProgress: {
            ...this.config.zoneProgress,
            [guide.id]: {
                ...currentProgress,
                lastVisitedAt: new Date().toISOString()
            }
        }
    });
}
function runGetZoneProgress(zoneId) {
    return (this.config.zoneProgress[zoneId] ?? {
        itemStates: {},
        likelyDoneKeywords: [],
        lastVisitedAt: null
    });
}
function runMergeLikelyDoneKeywords(guide, matchedKeywords) {
    const currentProgress = this.getZoneProgress(guide.id);
    const mergedKeywords = [
        ...new Set([
            ...currentProgress.likelyDoneKeywords,
            ...matchedKeywords
        ])
    ];
    const hasChanges = mergedKeywords.length !== currentProgress.likelyDoneKeywords.length ||
        mergedKeywords.some((keyword, index) => keyword !== currentProgress.likelyDoneKeywords[index]);
    if (!hasChanges) {
        return false;
    }
    this.config = this.configStore.update({
        zoneProgress: {
            ...this.config.zoneProgress,
            [guide.id]: {
                ...currentProgress,
                likelyDoneKeywords: mergedKeywords,
                lastVisitedAt: currentProgress.lastVisitedAt ?? new Date().toISOString()
            }
        }
    });
    this.broadcastState();
    return true;
}
function runMarkCurrentChecklistItemDone() {
    const guide = this.currentZone.guide;
    if (!guide) {
        return false;
    }
    const currentProgress = this.getZoneProgress(guide.id);
    const item = (0, checklist_1.buildChecklistDefinition)(guide).find((entry) => (entry.autoCompleteMode === 'manual' &&
        currentProgress.itemStates[entry.id]?.state !== 'done'));
    if (!item) {
        return false;
    }
    this.config = this.configStore.update({
        zoneProgress: {
            ...this.config.zoneProgress,
            [guide.id]: {
                ...currentProgress,
                itemStates: {
                    ...currentProgress.itemStates,
                    [item.id]: {
                        state: 'done',
                        timestamp: new Date().toISOString(),
                        detectedBy: 'manual',
                        originalText: item.text
                    }
                },
                lastVisitedAt: currentProgress.lastVisitedAt ?? new Date().toISOString()
            }
        }
    });
    this.broadcastState();
    return true;
}
function runUndoLastChecklistMark() {
    const guide = this.currentZone.guide;
    if (!guide) {
        return false;
    }
    const currentProgress = this.getZoneProgress(guide.id);
    const manualItemIds = new Set((0, checklist_1.buildChecklistDefinition)(guide)
        .filter((item) => item.autoCompleteMode === 'manual')
        .map((item) => item.id));
    const latestManualEntry = Object.entries(currentProgress.itemStates)
        .filter(([itemId, progress]) => (manualItemIds.has(itemId) &&
        progress.state === 'done' &&
        progress.detectedBy === 'manual'))
        .sort((left, right) => (right[1].timestamp.localeCompare(left[1].timestamp)))[0];
    if (!latestManualEntry) {
        return false;
    }
    const nextItemStates = { ...currentProgress.itemStates };
    delete nextItemStates[latestManualEntry[0]];
    this.config = this.configStore.update({
        zoneProgress: {
            ...this.config.zoneProgress,
            [guide.id]: {
                ...currentProgress,
                itemStates: nextItemStates
            }
        }
    });
    this.broadcastState();
    return true;
}
function runSetLogStatus(status, message) {
    this.runtime.logWatcherStatus = status;
    this.runtime.logWatcherMessage = message;
    this.scheduleLogFileInfoRefresh();
    this.broadcastState();
}

function touchZoneLap() {
    const game = this.gameRunning === true;
    const name = game ? (this.liveZoneName || "") : "";
    const kind = game ? (this.liveSceneKind || "") : "closed";
    const play = game && Boolean(name) && kind === "gameplay";
    const now = Date.now();
    if (!this.zoneLapState) {
        this.zoneLapState = { name: "", startedAt: 0, frozenAt: 0 };
    }
    const lap = this.zoneLapState;
    if (!play) {
        if (lap.name && !lap.frozenAt)
            lap.frozenAt = now;
    }
    else if (lap.name !== name) {
        lap.name = name;
        lap.startedAt = now;
        lap.frozenAt = 0;
    }
    else if (lap.frozenAt) {
        lap.startedAt += now - lap.frozenAt;
        lap.frozenAt = 0;
    }
    return {
        name: play ? lap.name : "",
        startedAt: lap.startedAt,
        frozenAt: lap.frozenAt || 0,
        running: Boolean(play && lap.name),
        gameRunning: game,
        sceneKind: kind,
        place: !game ? "" : name,
        hasGuide: Boolean(game && name && this.currentZone?.guide && this.currentZone.rawZoneName === name),
        areaLevel: this.areaLevel || null
    };
}
function shownZone() {
    const game = this.gameRunning === true;
    const name = game ? (this.liveZoneName || "") : "";
    if (!name) {
        return { rawZoneName: "", guide: null, sceneKind: game ? "waiting" : "closed", actHint: null };
    }
    if (this.currentZone && this.currentZone.rawZoneName === name)
        return this.currentZone;
    return {
        rawZoneName: name,
        guide: null,
        sceneKind: this.liveSceneKind || "gameplay",
        actHint: null
    };
}
function runGetSnapshot() {
    const currentZone = shownZone.call(this);
    const currentGuideEntry = currentZone.guide;
    const currentZoneProgress = currentGuideEntry
        ? this.getZoneProgress(currentGuideEntry.id)
        : null;
    return {
        config: this.config,
        currentZone,
        currentGuideEntry,
        currentZoneProgress,
        currentChecklist: (0, checklist_1.buildChecklistViewItems)(currentGuideEntry, currentZoneProgress ?? undefined),
        guideEntries: this.guideService.getAll(),
        vendorCheckpoints: this.guideService.getVendorCheckpoints(),
        powerSpikes: this.guideService.getPowerSpikes(),
        campaignBonuses: this.campaignBonuses,
        activeLevelReminder: this.getActiveLevelReminder(),
        runtime: {
            ...this.runtime,
            timerNowMs: Date.now()
        },
        zoneLap: touchZoneLap.call(this)
    };
}
function runGetOverlaySnapshot() {
    const currentZone = shownZone.call(this);
    const currentGuideEntry = currentZone.guide;
    return {
        config: this.config,
        currentZone,
        currentGuideEntry,
        vendorCheckpoints: this.guideService.getVendorCheckpoints(),
        powerSpikes: this.guideService.getPowerSpikes(),
        campaignBonuses: this.campaignBonuses,
        runtime: {
            ...this.runtime,
            timerNowMs: Date.now()
        },
        zoneLap: touchZoneLap.call(this)
    };
}
function runGetUiPreferencesSnapshot() {
    return {
        config: {
            appLanguage: this.config.appLanguage,
            theme: this.config.theme,
            visualFxIntensity: this.config.visualFxIntensity
        }
    };
}
function runClearBroadcastTimer() {
    if (this.broadcastTimer) {
        clearTimeout(this.broadcastTimer);
        this.broadcastTimer = null;
    }
}
function runFlushBroadcastState() {
    this.broadcastTimer = null;
    const toolWindows = Object.values(this.toolWindows || {});
    const targetWindows = [
        this.overlayWindow,
        this.settingsWindow,
        this.companionWindow,
        this.infoWindow,
        this.communityWindow,
        this.supportWindow,
        ...toolWindows
    ].filter((win) => (win &&
        !win.isDestroyed() &&
        win.isVisible() &&
        !win.webContents.isDestroyed() &&
        !win.webContents.isLoading()));
    if (targetWindows.length === 0) {
        this.pendingSnapshot = null;
        return;
    }
    const overlayTargets = targetWindows.filter((win) => win === this.overlayWindow || toolWindows.includes(win));
    const uiPreferencesTargets = targetWindows.filter((win) => (win === this.infoWindow ||
        win === this.communityWindow ||
        win === this.supportWindow));
    const appTargets = targetWindows.filter((win) => (win !== this.overlayWindow &&
        !toolWindows.includes(win) &&
        win !== this.infoWindow &&
        win !== this.communityWindow &&
        win !== this.supportWindow));
    const pendingSnapshot = this.pendingSnapshot;
    this.pendingSnapshot = null;
    if (overlayTargets.length > 0) {
        const overlaySnapshot = this.getOverlaySnapshot();
        for (const win of overlayTargets) {
            win.webContents.send('app:state-changed', overlaySnapshot);
        }
    }
    if (uiPreferencesTargets.length > 0) {
        const uiPreferencesSnapshot = this.getUiPreferencesSnapshot();
        for (const win of uiPreferencesTargets) {
            win.webContents.send('app:ui-preferences-changed', uiPreferencesSnapshot);
        }
    }
    if (appTargets.length > 0) {
        const snapshot = pendingSnapshot ?? this.getSnapshot();
        for (const win of appTargets) {
            win.webContents.send('app:state-changed', snapshot);
        }
    }
}
function runBroadcastState() {
    // Build snapshots lazily in flushBroadcastState(). Creating a full snapshot is
    // relatively expensive (guide lists, checklist view, bonuses). During combat
    // and area loading the log watcher can request several broadcasts in a short
    // burst; doing getSnapshot() for each request was enough to make the overlay
    // feel frozen. The flush always reads the latest app state, so no data is lost.
    this.pendingSnapshot = null;
    if (this.broadcastTimer) {
        return;
    }
    this.broadcastTimer = setTimeout(() => {
        this.flushBroadcastState();
    }, app_environment_1.BROADCAST_THROTTLE_MS);
}
function runWatchGameProcess() {
    const node_child_process_1 = require("node:child_process");
    const names = ["PathOfExile", "PathOfExile2", "PathOfExileSteam", "PathOfExile_x64", "PathOfExile_x64Steam"];
    const poll = () => {
        node_child_process_1.execFile("tasklist", ["/FO", "CSV", "/NH"], { windowsHide: true, timeout: 4000 }, (error, stdout) => {
            // A failed or timed-out poll says nothing about the game; keep the last known state.
            if (error && this.gameSeenOnce)
                return;
            const text = String(stdout || "");
            const running = !error && names.some((name) => text.toLowerCase().includes(name.toLowerCase()));
            const was = this.gameRunning === true;
            if (running === was && this.gameSeenOnce)
                return;
            this.gameRunning = running;
            if (!running) {
                this.liveZoneName = "";
                this.liveSceneKind = "closed";
            }
            else if (!was) {
                this.liveZoneName = "";
                this.liveSceneKind = "waiting";
            }
            this.gameSeenOnce = true;
            this.broadcastState();
        });
    };
    poll();
    this.gameWatchTimer = setInterval(poll, 3000);
}
//# sourceMappingURL=app-state-controller.js.map