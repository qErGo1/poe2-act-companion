"use strict";
// Keeps helper windows (price badges, tool windows, toasts, the price check panel, dialogs) out of
// Alt+Tab and the taskbar on Windows. On Windows skipTaskbar / type "toolbar" set WS_EX_TOOLWINDOW,
// but showing, focusing or re-styling a window can bring it back into Alt+Tab, so the flag is
// re-applied after every show, focus, restore and raise. Windows the user opens on purpose
// (main overlay, settings, companion, info, community, support, report, sign-in) are not touched.
Object.defineProperty(exports, "__esModule", { value: true });

const guarded = new WeakSet();

function keepOutOfTaskbar(win) {
    if (!win || win.isDestroyed()) return;
    try { win.setSkipTaskbar(true); } catch { /* window going away */ }
}

// Call right after creating a helper window. Returns the window.
function guardTaskbar(win) {
    if (!win || guarded.has(win)) return win;
    guarded.add(win);
    keepOutOfTaskbar(win);
    for (const ev of ["show", "focus", "restore", "always-on-top-changed"]) win.on(ev, () => keepOutOfTaskbar(win));
    win.once("ready-to-show", () => keepOutOfTaskbar(win));
    return win;
}

exports.keepOutOfTaskbar = keepOutOfTaskbar;
exports.guardTaskbar = guardTaskbar;
