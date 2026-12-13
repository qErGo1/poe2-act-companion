"use strict";
// Regression (1.1.1): every helper window stays out of Alt+Tab / the taskbar. The 1.1.0 price check
// panel was focusable and never re-applied skipTaskbar after show, so it showed up in Alt+Tab.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { guardTaskbar, keepOutOfTaskbar } = require("../main/window-taskbar");

class FakeWin extends EventEmitter {
  constructor() { super(); this.calls = []; this.dead = false; }
  isDestroyed() { return this.dead; }
  setSkipTaskbar(v) { this.calls.push(v); }
}

test("guardTaskbar sets skipTaskbar and re-applies it after show, focus, restore and always-on-top changes", () => {
  const w = guardTaskbar(new FakeWin());
  assert.deepEqual(w.calls, [true]);
  for (const ev of ["show", "focus", "restore", "always-on-top-changed", "ready-to-show"]) w.emit(ev);
  assert.equal(w.calls.length, 6);
  assert.ok(w.calls.every((v) => v === true));
  guardTaskbar(w); // idempotent: no duplicate listeners
  w.emit("show");
  assert.equal(w.calls.length, 7);
  w.dead = true;
  keepOutOfTaskbar(w);
  assert.equal(w.calls.length, 7);
});

// Every BrowserWindow creation in the shipped app, and how it stays out of Alt+Tab.
const APP = process.env.PACKAGED_APP || "/workspace/poe2-act-companion/work087/POE2 Act Companion Overlay/resources/app";
const MAIN = path.join(APP, "dist-electron", "main");
// Windows the user opens on purpose as normal app windows.
const USER_WINDOWS = new Set([
  "app-window-controller.js:this.overlayWindow", "app-window-controller.js:this.settingsWindow", "app-window-controller.js:this.companionWindow",
  "app-window-controller.js:this.infoWindow", "app-window-controller.js:this.communityWindow", "app-window-controller.js:this.supportWindow",
  "app-window-controller.js:this.reportWindow", "poe-signin.js:win"
]);
const HELPERS = new Set([
  "app-window-controller.js:win", "price-badges.js:overlay", "price-badges.js:vision", "market-adviser.js:win", "price-check.js:win",
  "app-close-confirmation.js:closeConfirmWindow", "app-update-controller.js:this.updateWindow", "badge-test.js:win"
]);

function creations() {
  const out = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith(".js")) {
    const src = fs.readFileSync(p, "utf8");
    const re = /(?:const|let|var)?\s*([\w.]+)\s*=\s*new\s+(?:electron_1\.)?BrowserWindow\(/g;
    let m;
    while ((m = re.exec(src))) {
      // the constructor options: up to the matching closing paren
      let depth = 0, i = re.lastIndex - 1;
      for (; i < src.length; i++) { if (src[i] === "(") depth++; else if (src[i] === ")" && --depth === 0) break; }
      const opts = src.slice(re.lastIndex, i);
      const after = src.slice(i, i + 2500);
      out.push({ file: path.basename(p), name: m[1], opts, after, src });
    }
  } } };
  walk(MAIN);
  return out;
}

test("every BrowserWindow in the packaged app is a known user window or a guarded helper window", { skip: !fs.existsSync(MAIN) }, () => {
  const list = creations();
  assert.ok(list.length >= 13, "found " + list.length);
  for (const c of list) {
    const key = c.file + ":" + c.name;
    if (USER_WINDOWS.has(key)) continue;
    assert.ok(HELPERS.has(key), "new window not classified (add Alt+Tab handling): " + key);
    if (c.file === "badge-test.js") { assert.match(c.src, /setSkipTaskbar\(true\)/); continue; } // diagnostic windows, off unless the flag file exists
    assert.match(c.opts, /skipTaskbar:\s*true/, key + " must be created with skipTaskbar: true");
    assert.match(c.after, /guardTaskbar\(/, key + " must go through guardTaskbar so skipTaskbar is re-applied after show/focus");
  }
});

test("helper windows that can take focus are tool windows (type toolbar)", { skip: !fs.existsSync(MAIN) }, () => {
  for (const c of creations()) {
    const key = c.file + ":" + c.name;
    if (["price-check.js:win", "app-window-controller.js:win", "price-badges.js:overlay"].includes(key)) assert.match(c.opts, /type:\s*["']toolbar["']/, key);
  }
  const pc = fs.readFileSync(path.join(MAIN, "services", "price-check.js"), "utf8");
  assert.equal((pc.match(/showInactive\(\);[\s\S]{0,80}?(setSkipTaskbar\(true\)|keepOutOfTaskbar\()/g) || []).length, 2, "price check re-applies skipTaskbar right after both shows");
});
