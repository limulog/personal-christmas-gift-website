/* LimuMaze — a real, playable maze (collision detection, keyboard + touch controls). */
(function () {
  'use strict';
  const D = window.LIMU_MAZE;
  const N = D.size;
  const DIRS = {
    up:    { dc: 0,  dr: -1, bit: 1 },
    right: { dc: 1,  dr: 0,  bit: 2 },
    down:  { dc: 0,  dr: 1,  bit: 4 },
    left:  { dc: -1, dr: 0,  bit: 8 }
  };
  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right'
  };
  const SPEED = 11; // cells per second

  function loadImg(src) { const i = new Image(); i.src = src; return i; }

  function mount(opts) {
    const canvas = opts.canvas, board = opts.board, dpad = opts.dpad;
    const ctx = canvas.getContext('2d');
    const berry = loadImg('/assets/characters/berry_maze.png');
    const limu = loadImg('/assets/characters/limu_maze.png');

    let dpr = 1, size = 0, cell = 0, margin = 0;
    let pos, target, moving, queue, held, steps, won, trail, raf, last, lastBump = 0;
    const cleanups = [];

    function layout() {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      size = canvas.clientWidth || 320;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      margin = size * 0.075;
      cell = (size - margin * 2) / N;
    }

    function reset() {
      pos = { c: D.start.col, r: D.start.row };
      target = { c: pos.c, r: pos.r };
      moving = false; queue = []; held = null; steps = 0; won = false;
      trail = [{ c: pos.c, r: pos.r }];
      if (opts.onStep) opts.onStep(0);
    }

    const cx = (c) => margin + (c + 0.5) * cell;
    const cy = (r) => margin + (r + 0.5) * cell;

    function bump() {
      const t = performance.now();
      if (t - lastBump < 220) return;
      lastBump = t;
      if (opts.onBump) opts.onBump();
    }

    function tryMove(dirName) {
      const d = DIRS[dirName];
      const c = Math.round(pos.c), r = Math.round(pos.r);
      if (D.cells[r][c] & d.bit) return bump();          // wall in the way
      const nc = c + d.dc, nr = r + d.dr;
      if (nc < 0 || nc >= N || nr < 0 || nr >= N) return bump(); // maze border
      target = { c: nc, r: nr };
      moving = true;
    }

    function update(dt) {
      if (won) return;
      if (!moving) {
        const dir = queue.shift() || held;
        if (dir) tryMove(dir);
      }
      if (moving) {
        const dist = SPEED * dt;
        const dx = target.c - pos.c, dy = target.r - pos.r;
        const len = Math.hypot(dx, dy);
        if (len <= dist) {
          pos.c = target.c; pos.r = target.r; moving = false;
          steps++; trail.push({ c: pos.c, r: pos.r });
          if (opts.onStep) opts.onStep(steps);
          if (pos.c === D.finish.col && pos.r === D.finish.row) {
            won = true; held = null; queue = [];
            if (opts.onWin) opts.onWin({ steps });
          }
        } else {
          pos.c += (dx / len) * dist; pos.r += (dy / len) * dist;
        }
      }
    }

    // ---------- drawing ----------
    function pixelHeart(x, y, s, color) {
      const rows = ['01101100', '11111110', '11111110', '01111100', '00111000', '00010000'];
      ctx.fillStyle = color;
      rows.forEach((row, j) => [...row].forEach((v, i) => { if (v === '1') ctx.fillRect(x + i * s, y + j * s, s, s); }));
    }
    function arrow(x, y, s, color) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x - s, y + s); ctx.closePath(); ctx.fill();
    }

    function draw(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#fdf6e3'; ctx.fillRect(0, 0, size, size);

      // start + finish tint
      ctx.fillStyle = 'rgba(160,190,255,.45)';
      ctx.fillRect(margin + D.start.col * cell, margin + D.start.row * cell, cell, cell);
      ctx.fillStyle = 'rgba(255,226,122,.65)';
      ctx.fillRect(margin + D.finish.col * cell, margin + D.finish.row * cell, cell, cell);

      // trail
      if (trail.length > 1) {
        ctx.strokeStyle = 'rgba(255,143,184,.55)'; ctx.lineWidth = Math.max(3, cell * 0.28);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(cx(trail[0].c), cy(trail[0].r));
        for (let i = 1; i < trail.length; i++) ctx.lineTo(cx(trail[i].c), cy(trail[i].r));
        if (moving) ctx.lineTo(cx(pos.c), cy(pos.r));
        ctx.stroke();
      }

      // walls
      ctx.strokeStyle = '#2d3254'; ctx.lineWidth = Math.max(2, size * 0.0065);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const m = D.cells[r][c];
        const x0 = margin + c * cell, y0 = margin + r * cell, x1 = x0 + cell, y1 = y0 + cell;
        if (m & 1) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
        if (m & 8) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
        if (c === N - 1 && (m & 2)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
        if (r === N - 1 && (m & 4)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
      }
      ctx.stroke();

      // START / FINISH arrows
      const pulse = 1 + Math.sin(t / 220) * 0.12;
      arrow(margin * 0.5, cy(D.start.row), margin * 0.28 * pulse, '#5a6ad0');
      arrow(size - margin * 0.5, cy(D.finish.row), margin * 0.28 * pulse, '#e0a800');
      ctx.font = `${Math.max(7, size * 0.02)}px Silkscreen, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = '#5b3f87';
      ctx.fillText('START', margin * 0.5, cy(D.start.row) - cell * 0.62);
      ctx.fillText('END', size - margin * 0.5, cy(D.finish.row) - cell * 0.62);

      // Limu waits at the finish (bobbing a little)
      const spriteH = cell * 1.75;
      const bob = Math.sin(t / 260) * cell * 0.08;
      drawSprite(limu, cx(D.finish.col), margin + (D.finish.row + 1) * cell + cell * 0.12 + bob, spriteH);
      pixelHeart(cx(D.finish.col) - cell * 0.28, margin + D.finish.row * cell - cell * 0.5 + bob, Math.max(2, cell * 0.075), '#ff8fb8');

      // Berry
      const bx = cx(pos.c), by = margin + (pos.r + 1) * cell + cell * 0.12;
      drawSprite(berry, bx, margin + (pos.r + 1) * cell + cell * 0.12 + (moving ? -Math.abs(Math.sin(t / 60)) * cell * 0.1 : 0), spriteH, true);
      void by;
    }

    function drawSprite(img, x, yBottom, h, shadow) {
      if (!img.complete || !img.naturalWidth) return;
      const w = h * img.naturalWidth / img.naturalHeight;
      if (shadow) {
        ctx.fillStyle = 'rgba(90,60,140,.22)';
        ctx.beginPath(); ctx.ellipse(x, yBottom - cell * 0.1, w * 0.32, cell * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.drawImage(img, x - w / 2, yBottom - h, w, h);
    }

    function loop(t) {
      const dt = Math.min(0.05, ((t - (last || t)) / 1000));
      last = t;
      update(dt);
      draw(t);
      raf = requestAnimationFrame(loop);
    }

    // ---------- input ----------
    function onKey(e) {
      const dir = KEYS[e.key];
      if (!dir) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      e.preventDefault();
      if (!e.repeat) { queue.push(dir); if (queue.length > 2) queue.shift(); }
      held = dir;
    }
    function onKeyUp(e) { if (KEYS[e.key] && held === KEYS[e.key]) held = null; }
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    cleanups.push(() => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); });

    // swipe / drag on the board
    let sx = 0, sy = 0, dragging = false;
    function pd(e) { dragging = true; sx = e.clientX; sy = e.clientY; try { board.setPointerCapture(e.pointerId); } catch (_) {} }
    function pm(e) {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return;
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      queue.push(dir); if (queue.length > 2) queue.shift();
      held = dir; sx = e.clientX; sy = e.clientY;
    }
    function pu() { dragging = false; held = null; }
    board.addEventListener('pointerdown', pd); board.addEventListener('pointermove', pm);
    board.addEventListener('pointerup', pu); board.addEventListener('pointercancel', pu);
    cleanups.push(() => { board.removeEventListener('pointerdown', pd); board.removeEventListener('pointermove', pm); board.removeEventListener('pointerup', pu); board.removeEventListener('pointercancel', pu); });

    // on-screen d-pad
    if (dpad) {
      dpad.querySelectorAll('.dp').forEach((b) => {
        const dir = b.dataset.dir;
        const down = (e) => { e.preventDefault(); b.classList.add('held'); queue.push(dir); if (queue.length > 2) queue.shift(); held = dir; try { b.setPointerCapture(e.pointerId); } catch (_) {} };
        const up = () => { b.classList.remove('held'); if (held === dir) held = null; };
        b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up);
        b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
      });
    }

    const ro = (window.ResizeObserver ? new ResizeObserver(() => layout()) : null);
    if (ro) { ro.observe(canvas); cleanups.push(() => ro.disconnect()); }

    layout(); reset();
    raf = requestAnimationFrame(loop);

    return {
      restart() { reset(); },
      destroy() { cancelAnimationFrame(raf); cleanups.forEach((f) => f()); },
      // exposed for automated testing
      _debug: { get pos() { return { ...pos }; }, tryMove, get won() { return won; }, step: (dir) => { queue.push(dir); } }
    };
  }

  // Pure helper used by tests: breadth-first search to prove the maze is solvable
  function solvable() {
    const seen = new Set([D.start.row * N + D.start.col]);
    const q = [[D.start.col, D.start.row]];
    while (q.length) {
      const [c, r] = q.shift();
      if (c === D.finish.col && r === D.finish.row) return true;
      for (const k in DIRS) {
        const d = DIRS[k];
        if (D.cells[r][c] & d.bit) continue;
        const nc = c + d.dc, nr = r + d.dr;
        if (nc < 0 || nc >= N || nr < 0 || nr >= N) continue;
        const id = nr * N + nc;
        if (!seen.has(id)) { seen.add(id); q.push([nc, nr]); }
      }
    }
    return false;
  }

  window.LimuMaze = { mount, solvable };
})();
