"use strict";
// Clipboard change counter (1.1.1). Copying the same item again leaves the clipboard text unchanged,
// so comparing text misses the new copy. Windows keeps a sequence number that increases on every
// clipboard update (GetClipboardSequenceNumber, user32), which tells a fresh copy from an old one.
// Loaded through koffi (MIT) from the bundled native library; no process is started, so no console
// window can appear. On other systems, or if the library cannot load, returns null and the caller
// falls back to comparing text.
Object.defineProperty(exports, "__esModule", { value: true });

let fn = null, tried = false, loadError = null;
function load() {
    tried = true;
    if (process.platform !== "win32") return null;
    try {
        const koffi = require("koffi");
        const lib = koffi.load("user32.dll");
        fn = lib.func("uint32 __stdcall GetClipboardSequenceNumber()");
    } catch (e) { loadError = e.message; fn = null; }
    return fn;
}
function clipboardSequence() {
    if (!tried) load();
    if (!fn) return null;
    try { return fn(); } catch { return null; }
}
exports.clipboardSequence = clipboardSequence;
exports.loadError = () => loadError;
