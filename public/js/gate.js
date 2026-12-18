/* Secret-date entrance + one-time Christmas welcome. The date is checked on the SERVER; it is not in this file. */
(() => {
  'use strict';
  const LL = window.LL, { $, pxSvg } = LL;
  const gate = $('#gate'), welcome = $('#welcome');

  function snow(el, n) {
    if (el.dataset.done) return; el.dataset.done = '1';
    for (let i = 0; i < n; i++) {
      const f = document.createElement('span'); f.className = 'flake';
      const sz = 3 + Math.random() * 5; f.style.width = f.style.height = sz + 'px';
      f.style.left = Math.random() * 100 + '%'; f.style.setProperty('--y', Math.random() * 90);
      f.style.setProperty('--sway', (Math.random() * 40 - 20) + 'px');
      f.style.animationDuration = (7 + Math.random() * 9) + 's'; f.style.animationDelay = (-Math.random() * 14) + 's';
      f.style.opacity = (0.55 + Math.random() * 0.4).toFixed(2); el.appendChild(f);
    }
  }
  function twinkles() {
    const el = $('#wTwinkles'); if (el.children.length) return;
    const cols = ['#ffe27a', '#ffffff', '#ffc3db'];
    for (let i = 0; i < 14; i++) {
      const t = document.createElement('span'); t.className = 'tw';
      t.style.left = Math.random() * 94 + '%'; t.style.top = Math.random() * 70 + '%'; t.style.animationDelay = (Math.random() * 2.6).toFixed(2) + 's';
      const s = 10 + Math.random() * 14; t.style.width = t.style.height = s + 'px';
      t.innerHTML = pxSvg(LL.STAR, { Y: cols[i % 3], W: '#ffffff' }); el.appendChild(t);
    }
  }

  async function showWelcome(replay) {
    let w;
    try { w = await LL.api('/welcome'); } catch (e) { LL.toast(e.message); return; }
    $('#wTitle').textContent = w.title; $('#wSub').textContent = w.subtitle; $('#wLetterTitle').textContent = w.letterTitle;
    const body = $('#wLetterBody'); body.textContent = '';
    String(w.letter).split(/\n\s*\n/).forEach((para, i) => {
      const p = document.createElement('p'); p.textContent = para.trim(); p.style.animationDelay = (1.5 + i * 0.6) + 's'; body.appendChild(p);
    });
    const btn = $('#wBtn'); btn.textContent = w.button;
    snow($('#welcome .snow'), 34); twinkles();
    welcome.hidden = false; welcome.querySelector('.welcome-scroll').scrollTop = 0;
    const stop = LL.ambient($('#wFx'), 650);
    const burstNow = () => LL.burst($('#wFx'), '50%', '30%', 8, 150, { stars: 0.5 });
    setTimeout(burstNow, 700);
    return new Promise((resolve) => {
      btn.onclick = async () => {
        btn.disabled = true;
        if (!replay) { try { await LL.api('/welcome/seen', {}); } catch (_) {} }   // opening the website never costs kisses
        stop(); burstNow(); welcome.classList.add('leaving');
        setTimeout(() => { welcome.hidden = true; welcome.classList.remove('leaving'); btn.disabled = false; resolve(); }, 650);
      };
    });
  }
  LL.showWelcome = showWelcome;

  function digitsFormat(v) {
    const d = v.replace(/\D/g, '').slice(0, 8);
    return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join(' / ');
  }

  function showGate() {
    gate.hidden = false; snow($('#gate .snow'), 16);
    const input = $('#gateInput'), err = $('#gateErr'), card = $('#gateForm'), btn = $('#gateBtn');
    input.addEventListener('input', () => { input.value = digitsFormat(input.value); err.textContent = ''; });
    setTimeout(() => input.focus(), 300);
    card.addEventListener('submit', async (e) => {
      e.preventDefault(); if (btn.disabled) return;
      btn.disabled = true; err.textContent = '';
      try {
        const r = await LL.api('/entrance', { password: input.value });
        input.value = '';
        gate.classList.add('leaving');
        await LL.wait(500); gate.hidden = true;
        if (!r.welcomeSeen) await showWelcome(false);
        await LL.start();
      } catch (ex) {
        err.textContent = ex.message; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        input.select();
      } finally { btn.disabled = false; }
    });
  }

  (async function init() {
    let st = null;
    try { st = await (await fetch('/api/entrance/status')).json(); } catch (_) {}
    if (!st) { showGate(); $('#gateErr').textContent = "Can't reach the server. Is LimuLog running?"; return; }
    if (st.unlocked) { if (!st.welcomeSeen) await showWelcome(false); await LL.start(); }
    else showGate();
  })();
})();
