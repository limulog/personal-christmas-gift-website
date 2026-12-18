/* Cooking Together: a real drag-and-drop pasta game (mouse + touch). The kiss cost is charged only AFTER the dish is finished. */
(() => {
  'use strict';
  const LL = window.LL, { $, $$, S, burst, toast, wait, floatText, isReduced } = LL;
  const ln = 'stroke="#5b3f87" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';
  const face = (x, y) => `<circle cx="${x - 4}" cy="${y}" r="1.7" fill="#5b3f87"/><circle cx="${x + 4}" cy="${y}" r="1.7" fill="#5b3f87"/><path d="M${x - 2} ${y + 3}q2 2 4 0" fill="none" stroke="#5b3f87" stroke-width="1.6" stroke-linecap="round"/>`;
  const svg = (inner) => `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;

  // Cute ingredient icons (original vector drawings). "soup" = the colour they tint the pot.
  const ING = [
    { id: 'pasta', name: 'Pasta', say: 'Yum, pasta!', soup: '#ffe08a', svg: svg(`<rect x="13" y="6" width="7" height="35" rx="3.5" fill="#ffe08a" ${ln}/><rect x="20.5" y="4" width="7" height="37" rx="3.5" fill="#ffe9a8" ${ln}/><rect x="28" y="6" width="7" height="35" rx="3.5" fill="#ffe08a" ${ln}/><rect x="10" y="20" width="28" height="8" rx="4" fill="#ff8fb8" ${ln}/>${face(24, 24.5)}`) },
    { id: 'sauce', name: 'Tomato sauce', say: 'So saucy!', soup: '#ff8f7d', svg: svg(`<rect x="10" y="13" width="28" height="30" rx="7" fill="#ff7b7b" ${ln}/><rect x="12" y="6" width="24" height="9" rx="3" fill="#e8e0f5" ${ln}/><rect x="15" y="22" width="18" height="14" rx="4" fill="#fff" ${ln}/>${face(24, 28)}`) },
    { id: 'garlic', name: 'Garlic', say: 'Smells so good!', soup: '#fff1d6', svg: svg(`<path d="M24 5c1 5 0 7-6 12-7 5-8 17 1 22 3 2 7 2 10 0 9-5 8-17 1-22-6-5-7-7-6-12z" fill="#fff6e8" ${ln}/><path d="M24 12v26M17 20c-2 6 0 12 3 17M31 20c2 6 0 12-3 17" fill="none" stroke="#d8c7ac" stroke-width="1.6"/>${face(24, 29)}`) },
    { id: 'onion', name: 'Onion', say: 'No crying, promise!', soup: '#e6c2f0', svg: svg(`<ellipse cx="24" cy="29" rx="16" ry="14" fill="#e3b8ee" ${ln}/><path d="M24 15c-3-4-2-8 0-10 2 2 3 6 0 10z" fill="#9fd694" ${ln}/><path d="M16 22c-3 5-3 10 0 14M32 22c3 5 3 10 0 14" fill="none" stroke="#c48ad6" stroke-width="1.8"/>${face(24, 30)}`) },
    { id: 'oil', name: 'Olive oil', say: 'Nice and silky!', soup: '#d9e68a', svg: svg(`<path d="M20 4h8v9l5 7v21a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4V20l5-7z" fill="#c9dc6a" ${ln}/><rect x="19" y="3" width="10" height="5" rx="1.5" fill="#8a6f3d" ${ln}/><rect x="17" y="24" width="14" height="12" rx="3" fill="#fff8d6" ${ln}/>${face(24, 29)}`) },
    { id: 'salt', name: 'Salt', say: 'Just a pinch!', soup: '#e9f1ff', svg: svg(`<rect x="12" y="16" width="24" height="26" rx="6" fill="#fff" ${ln}/><path d="M12 17q12-16 24 0z" fill="#8ec5ff" ${ln}/><circle cx="21" cy="11" r="1.1" fill="#fff"/><circle cx="27" cy="11" r="1.1" fill="#fff"/><circle cx="24" cy="8" r="1.1" fill="#fff"/>${face(24, 31)}`) },
    { id: 'pepper', name: 'Black pepper', say: 'Achoo!', soup: '#9a8ab0', svg: svg(`<rect x="14" y="17" width="20" height="25" rx="7" fill="#6f5f86" ${ln}/><rect x="16" y="6" width="16" height="12" rx="5" fill="#d3ae7e" ${ln}/><circle cx="24" cy="12" r="1.8" fill="#5b3f87"/><circle cx="21" cy="30" r=".9" fill="#fff"/>${face(24, 29).replace(/#5b3f87/g, '#fff')}`) },
    { id: 'parmesan', name: 'Parmesan', say: 'Cheesy!', soup: '#ffe9a0', svg: svg(`<path d="M5 35 29 12l14 9v15z" fill="#ffe9a3" ${ln}/><path d="M5 35h38" stroke="#5b3f87" stroke-width="2.4"/><circle cx="33" cy="23" r="2.2" fill="#f2cd70"/><circle cx="14" cy="32" r="1.8" fill="#f2cd70"/>${face(29, 31)}`) },
    { id: 'basil', name: 'Basil', say: 'So fresh!', soup: '#a9dca0', svg: svg(`<path d="M24 41C9 37 7 18 24 6c17 12 15 31 0 35z" fill="#8fd694" ${ln}/><path d="M24 39V12M24 22l-7-4M24 29l8-5" fill="none" stroke="#4f9a5a" stroke-width="1.8" stroke-linecap="round"/>${face(24, 30)}`) },
    { id: 'water', name: 'Water', say: 'Splash!', soup: '#a8d8ff', svg: svg(`<path d="M24 5C24 5 9 22 9 31a15 15 0 0 0 30 0C39 22 24 5 24 5z" fill="#9fd4ff" ${ln}/><path d="M16 30a8 8 0 0 0 5 7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>${face(24, 31)}`) }
  ];
  const TOTAL = ING.length;

  const tray = $('#tray'), zone = $('#potZone'), fx = $('#potFx'), say = $('#potSay'), bar = $('#cookBar'), count = $('#cookCount');
  const game = $('#cookGame'), reveal = $('#cookReveal'), msg = $('#cookMsg'), costEl = $('#cookCost'), again = $('#cookAgain'), sub = $('#cookSub'), soup = $('#potSoup');
  const FINAL = 'Made with love, seasoned with kisses. \uD83C\uDF5D\u2764\uFE0F';
  let added, finishing = false, charging = false, saved = false;

  const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function mixSoup() {
    const cols = [...added].map((id) => hexToRgb(ING.find((i) => i.id === id).soup));
    if (!cols.length) { soup.setAttribute('fill', '#bfe4ff'); return; }
    const avg = [0, 1, 2].map((k) => Math.round(cols.reduce((t, c) => t + c[k], 0) / cols.length));
    soup.setAttribute('fill', `rgb(${avg.join(',')})`);
  }
  function potSay(text) { say.textContent = text; say.classList.remove('pop'); void say.offsetWidth; say.classList.add('pop'); }
  function paintCost() {
    const a = S.actions.cooking;
    costEl.innerHTML = a.redeemed ? '<span class="ok">Already cooked together.</span> Cooking again is free.' : `Finishing the dish costs ${LL.costHTML(a.cost)}. One time only.`;
  }
  function progress() { bar.style.width = (added.size / TOTAL * 100) + '%'; count.textContent = added.size + ' / ' + TOTAL; }

  function resetGame() {
    added = new Set(); finishing = false; saved = false;
    game.hidden = false; reveal.hidden = true; again.hidden = true; msg.textContent = '';
    $('#cookScene').classList.remove('play', 'reveal-in');
    zone.classList.remove('done', 'over'); sub.textContent = 'Drag every ingredient into the pot.';
    tray.textContent = '';
    ING.forEach((ing) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ing'; b.dataset.id = ing.id; b.setAttribute('role', 'listitem');
      b.setAttribute('aria-label', ing.name + '. Drag into the pot, or press Enter to add.');
      b.innerHTML = ing.svg + '<span>' + ing.name + '</span>';
      tray.appendChild(b); bind(b, ing);
    });
    mixSoup(); progress(); potSay('Feed me!'); paintCost();
  }

  const inPot = (x, y) => { const r = zone.getBoundingClientRect(), m = 14; return x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m; };

  function bind(btn, ing) {
    let ghost = null, sx = 0, sy = 0, moved = false;
    btn.addEventListener('pointerdown', (e) => {
      if (added.has(ing.id) || finishing) return;
      e.preventDefault(); sx = e.clientX; sy = e.clientY; moved = false;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      ghost = document.createElement('div'); ghost.className = 'drag-ghost'; ghost.innerHTML = ing.svg;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; document.body.appendChild(ghost);
      btn.classList.add('dragging');
    });
    btn.addEventListener('pointermove', (e) => {
      if (!ghost) return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 6) moved = true;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      zone.classList.toggle('over', inPot(e.clientX, e.clientY));
    });
    const end = (e, cancelled) => {
      if (!ghost) return;
      const ok = !cancelled && inPot(e.clientX, e.clientY);
      zone.classList.remove('over'); btn.classList.remove('dragging');
      if (ok) { ghost.remove(); add(ing); }
      else {
        const g = ghost; g.classList.add('back'); setTimeout(() => g.remove(), 380);
        if (!moved && !cancelled) potSay('Drag me into the pot!');
        else if (moved) potSay('Over here, please!');
      }
      ghost = null;
    };
    btn.addEventListener('pointerup', (e) => end(e, false));
    btn.addEventListener('pointercancel', (e) => end(e, true));
    btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !added.has(ing.id) && !finishing) { e.preventDefault(); add(ing); } });
  }

  function add(ing) {
    if (added.has(ing.id) || finishing) return;
    added.add(ing.id);
    $(`.ing[data-id="${ing.id}"]`, tray).classList.add('used');
    zone.classList.remove('plop'); void zone.offsetWidth; zone.classList.add('plop');
    burst(fx, '50%', '45%', 4, 70, { stars: 0.6 });
    mixSoup(); progress(); potSay(ing.say);
    if (navigator.vibrate && !isReduced()) navigator.vibrate(12);
    if (added.size === TOTAL) finish();
  }

  async function finish() {
    finishing = true; zone.classList.add('done'); potSay('Perfect! Pasta for two!');
    burst(fx, '50%', '40%', 10, 120, { stars: 0.5 });
    await wait(isReduced() ? 300 : 1500);
    showReveal();
  }

  async function saveKiss() {
    if (charging || saved) return; charging = true; again.disabled = true;
    try {
      const c = await LL.chargeOnce('cooking', msg);
      saved = true; LL.sayInto(msg, FINAL);
      burst($('#cookFx'), '53%', '44%', 8, 120, { stars: 0.3 });
      again.textContent = 'Cook Again'; again.hidden = false; paintCost();
      if (c.charged) toast('Your cooking kiss was saved.');
    } catch (e) {
      toast(e.message); LL.sayInto(msg, 'The kiss got lost on the way.'); again.textContent = 'Try Saving Again'; again.hidden = false;
    } finally { charging = false; again.disabled = false; }
  }

  function showReveal() {
    game.hidden = true; reveal.hidden = false; sub.textContent = 'Dinner is served.';
    const sc = $('#cookScene'); sc.classList.add('reveal-in'); sc.classList.remove('play'); void sc.offsetWidth; sc.classList.add('play');
    window.scrollTo({ top: 0 });
    const t = isReduced() ? 50 : 1300;
    setTimeout(() => burst($('#cookFx'), '53%', '46%', 10, 130, { stars: 0.5 }), t);
    setTimeout(() => burst($('#cookFx'), '45%', '50%', 8, 110, { stars: 0.5 }), t + 700);
    setTimeout(() => sc.classList.remove('play'), isReduced() ? 300 : 3500);
    saveKiss();   // the cost is applied only now, after the game is finished
  }

  again.addEventListener('click', () => { if (!saved) saveKiss(); else resetGame(); });
  LL.views.cooking = () => { resetGame(); };
})();
