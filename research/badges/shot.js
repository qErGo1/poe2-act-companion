// Screenshot harness: shows a 1440p scene, runs the real price-badges service, captures the badge layer
// and composites it over the scene (OUT=png). Scene: SCENE=<png>.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path'), fs = require('fs');
app.setPath('userData', process.env.UD || '/tmp/shot-ud');
setTimeout(() => { console.log('TIMEOUT'); app.exit(2); }, 8 * 60 * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const d = screen.getPrimaryDisplay();
  const game = new BrowserWindow({ ...d.bounds, frame: false, show: true });
  const scene = process.env.SCENE;
  fs.writeFileSync(path.join(__dirname, 'shot.html'), `<body style="margin:0;background:#000;overflow:hidden"><img src="${path.basename(scene)}" style="display:block"></body>`);
  await game.loadFile(path.join(__dirname, 'shot.html'));
  const host = { gameRunning: true, isQuitting: false, overlayWindow: null };
  const pb = require(process.env.APP + '/dist-electron/main/services/price-badges.js').startPriceBadges(host);
  let last = null;
  pb.showCells = (payload) => { if ((payload.cells || []).length) last = payload; const w = pb.overlay; if (w && !w.isDestroyed()) w.webContents.send('badges:show', { width: payload.width, height: payload.height, cells: payload.cells }); };
  await sleep(+(process.env.WAIT || 60000));
  const img = await pb.overlay.webContents.capturePage();
  fs.writeFileSync('/tmp/shot-overlay.png', img.toPNG());
  fs.writeFileSync('/tmp/shot-cells.json', JSON.stringify(last));
  console.log('cells', last ? last.cells.length : 0, 'uniques', last ? last.cells.filter((c) => c.kind === 'unique').length : 0, JSON.stringify(pb.publicState().sources));
  app.exit(0);
});
