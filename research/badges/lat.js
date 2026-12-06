// Latency + CPU harness for the price badges at 2560x1440 under xvfb.
// APP=<packaged app dir>. Toggles the fake game between "closed" and "open" N times at random phases,
// records when the badge layer is told to show (cells>0) and to hide (cells==0), and samples CPU.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path'), fs = require('fs');
const APP = process.env.APP;
app.setPath('userData', process.env.UD || '/tmp/lat-ud');
const N = +(process.env.N || 16);
setTimeout(() => { console.log('TIMEOUT'); app.exit(2); }, 9 * 60 * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const d = screen.getPrimaryDisplay();
  const game = new BrowserWindow({ ...d.bounds, frame: false, show: true, webPreferences: { backgroundThrottling: false } });
  await game.loadFile(path.join(__dirname, 'game.html'));
  await sleep(500);
  const show = (k) => game.webContents.executeJavaScript(`show(${JSON.stringify(k)})`);
  await show('closed');
  const host = { gameRunning: true, isQuitting: false, overlayWindow: null };
  const pb = require(APP + '/dist-electron/main/services/price-badges.js').startPriceBadges(host);
  const procMs = []; let lastPayload = null; let shown = false, lastShowAt = 0, lastHideAt = 0, lastCells = 0;
  pb.showCells = (payload) => {
    const n = (payload.cells || []).length, t = Date.now(); lastPayload = payload;
    if (n && !shown) { shown = true; lastShowAt = t; lastCells = n; procMs.push(payload.ms); }
    if (!n && shown) { shown = false; lastHideAt = t; }
    if (n) lastCells = n;
  };
  // wait for the first real detection cycle to be ready (refs loaded)
  const t0 = Date.now();
  while (!/running/.test(pb.publicState().status.state) && Date.now() - t0 < 240000) await sleep(500);
  console.log('ready after', Date.now() - t0, 'ms', JSON.stringify(pb.publicState().status));
  await sleep(+(process.env.WAITMORE || 3000));
  console.log('book', JSON.stringify(pb.book && pb.book.stats));
  // warm-up: one open/close so caches/JIT are warm
  await show('open'); await sleep(2500); await show('closed'); await sleep(2500);
  const appear = [], hide = [];
  for (let i = 0; i < N; i++) {
    await sleep(700 + Math.random() * 600);
    const tOpen = await show('open'); const tO = Date.now();
    while (!shown && Date.now() - tO < 3000) await sleep(2);
    appear.push(shown ? lastShowAt - tO : NaN);
    await sleep(900 + Math.random() * 400);
    const tC = Date.now(); await show('closed'); const tCl = Date.now();
    while (shown && Date.now() - tCl < 3000) await sleep(2);
    hide.push(!shown ? lastHideAt - tCl : NaN);
  }
  const stat = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return { n: s.length, miss: a.length - s.length, min: s[0], p50: s[Math.floor(s.length / 2)], p90: s[Math.floor(s.length * 0.9)], max: s[s.length - 1], mean: Math.round(s.reduce((x, y) => x + y, 0) / s.length) }; };
  console.log('cells when open', lastCells, 'vision ms on first open frame', JSON.stringify(procMs));
  console.log('APPEAR ms', JSON.stringify(stat(appear)), JSON.stringify(appear));
  console.log('HIDE ms', JSON.stringify(stat(hide)), JSON.stringify(hide));
  // CPU: idle (closed) and open-unchanged, 20 s each, excluding the fake game's own renderer
  const gamePid = game.webContents.getOSProcessId();
  const cpu = async (label) => {
    const fs2 = require('fs'); const per = {}; const tick = () => { let t = 0; for (const p of app.getAppMetrics()) { if (p.pid === gamePid) continue; try { const f = fs2.readFileSync('/proc/' + p.pid + '/stat', 'utf8').split(') ')[1].split(' '); const v = (+f[11]) + (+f[12]); t += v; const k = p.type + ':' + p.pid; per[k] = v - (per[k] || 0); } catch {} } return t; };
    const c0 = tick(); app.getAppMetrics(); const f0 = lastPayload ? lastPayload.frames : 0; await sleep(20000); const f1 = lastPayload ? lastPayload.frames : 0;
    console.log('  frames handled in 20 s:', f1 - f0, 'last payload', JSON.stringify({ ms: lastPayload && lastPayload.ms, probeMs: lastPayload && lastPayload.probeMs, fullMs: lastPayload && lastPayload.fullMs, period: lastPayload && lastPayload.period }));
    const c1 = tick(); console.log('  /proc CPU of overlay processes: ' + ((c1 - c0) / 100 / 20 * 100).toFixed(2) + '% of one core', JSON.stringify(Object.fromEntries(Object.entries(per).map(([k, v]) => [k, (v / 100 / 20 * 100).toFixed(1) + '%']))));
    const m = app.getAppMetrics();
    const rows = m.filter((p) => p.pid !== gamePid).map((p) => ({ type: p.type, pid: p.pid, cpu: +p.cpu.percentCPUUsage.toFixed(2) }));
    const total = rows.reduce((s, r) => s + r.cpu, 0);
    console.log('CPU ' + label + ' total(% of one core)=' + total.toFixed(2), JSON.stringify(rows));
  };
  await show('closed'); await sleep(2000); await cpu('idle-closed');
  await show('open'); await sleep(2000); await cpu('open-unchanged');
  console.log('status', JSON.stringify(pb.publicState().status));
  app.exit(0);
});
