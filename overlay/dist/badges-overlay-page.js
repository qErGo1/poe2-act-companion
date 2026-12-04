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
      const font = Math.max(9, Math.round(h * 0.2));
      node.textContent = cell.text;
      node.className = "badge" + (/div$/.test(cell.text) ? " div" : /ex$/.test(cell.text) && /^</.test(cell.text) ? " cheap" : "");
      node.style.display = "block";
      node.style.fontSize = font + "px";
      // bottom-left corner: the stack size sits top-left and tier numerals bottom-right
      node.style.left = Math.round(cell.x * scale + 1) + "px";
      node.style.top = Math.round(cell.y * scale + h - font * 1.25 - 1) + "px";
      node.style.maxWidth = Math.round(w - 2) + "px";
    });
  }
  api.on("badges:show", paint);
})();
