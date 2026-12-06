(() => {
  "use strict";
  // Draws the price badges. The window is click-through and covers the game's display.
  const api = window.poeBadges;
  const pool = [];
  function paint(payload) {
    const cells = (payload && payload.cells) || [];
    const scale = payload && payload.width ? window.innerWidth / payload.width : 1;
    while (pool.length < cells.length) {
      const node = document.createElement("div");
      node.className = "badge";
      document.body.appendChild(node);
      pool.push(node);
    }
    pool.forEach((node, index) => {
      const cell = cells[index];
      if (!cell) { node.style.display = "none"; return; }
      const w = cell.w * scale, h = cell.h * scale;
      // One slot's height sets the size, also for multi-cell uniques.
      const font = Math.max(9, Math.round((cell.u ? cell.u * scale : h) * 0.2));
      node.textContent = cell.text;
      node.className = "badge" + (cell.kind === "unique" ? " unique" : "") + (/div$/.test(cell.text) ? " div" : /ex$/.test(cell.text) && /^~?</.test(cell.text) ? " cheap" : "");
      node.style.display = "block";
      node.style.fontSize = font + "px";
      // bottom-left corner: the stack size sits top-left and tier numerals bottom-right
      node.style.left = Math.round(cell.x * scale + 1) + "px";
      node.style.top = Math.round(cell.y * scale + h - font * 1.25 - 1) + "px";
      node.style.maxWidth = Math.round(w - 2) + "px";
    });
  }
  // Test pattern (support only, price-badges-test.flag): a thick border and a big label.
  let testNodes = null;
  function paintTest(t) {
    if (!t) return;
    if (!testNodes) {
      const border = document.createElement("div");
      const label = document.createElement("div");
      document.body.appendChild(border); document.body.appendChild(label);
      testNodes = { border, label };
    }
    const b = testNodes.border.style, l = testNodes.label.style;
    b.position = "fixed"; b.left = b.top = (t.inset || 0) + "px"; b.right = b.bottom = (t.inset || 0) + "px";
    b.border = (t.thick || 14) + "px solid " + t.color; b.boxSizing = "border-box"; b.pointerEvents = "none";
    testNodes.label.textContent = t.label;
    l.position = "fixed"; l.left = t.lx + "%"; l.top = t.ly + "%"; l.transform = "translate(-50%, -50%)";
    l.font = "900 " + (t.font || 64) + "px 'Segoe UI', sans-serif"; l.color = t.color; l.whiteSpace = "nowrap";
    l.background = "rgba(0,0,0,0.75)"; l.padding = "6px 18px"; l.border = "4px solid " + t.color; l.borderRadius = "8px";
  }
  api.on("badges:show", (payload) => { paint(payload); if (payload && payload.test) paintTest(payload.test); });
})();
