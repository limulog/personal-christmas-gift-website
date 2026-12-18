/* LimuLog front-end. The server (SQLite) is the source of truth for every kiss. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const isReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (s) => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const kissWord = (n) => (String(n) === '1' ? 'kiss' : 'kisses');
  const pick = (arr, not) => { let v; do { v = arr[Math.floor(Math.random() * arr.length)]; } while (arr.length > 1 && v === not); return v; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // "143 quintillion" style text for huge numbers (display only, the real number is always the exact string)
  const SCALES = [[21, 'sextillion'], [18, 'quintillion'], [15, 'quadrillion'], [12, 'trillion'], [9, 'billion'], [6, 'million']];
  function humanNum(str) {
    const s = String(str).replace(/^0+(?=\d)/, '');
    if (s.length < 7) return fmt(s);
    const n = BigInt(s);
    for (const [k, name] of SCALES) {
      if (s.length > k) {
        const unit = 10n ** BigInt(k);
        const tenths = (n * 10n + unit / 2n) / unit;               // rounded to 1 decimal
        const whole = tenths / 10n, dec = tenths % 10n;
        const exact = n === (whole * 10n + dec) * unit / 10n;
        return (exact ? '' : '\u2248 ') + whole + (dec ? '.' + dec : '') + ' ' + name;
      }
    }
    return fmt(s);
  }
  const shortNum = humanNum;

  /* ---------------- pixel art helpers ---------------- */
  function pxSvg(rows, pal) {
    const w = rows[0].length, h = rows.length, groups = {};
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) (groups[ch] = groups[ch] || []).push(`M${x} ${y}h1v1h-1z`); }));
    const paths = Object.keys(groups).map((k) => `<path fill="${pal[k]}" d="${groups[k].join('')}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${paths}</svg>`;
  }
  const HEART = ['..DDD.DDD..', '.DPPPDPPPD.', 'DPLLPPPPPPD', 'DPLPPPPPPPD', 'DPPPPPPPPPD', '.DPPPPPPPD.', '..DPPPPPD..', '...DPPPD...', '....DPD....', '.....D.....'];
  const STAR = ['...Y...', '...Y...', '..YWY..', 'YYWWWYY', '..YWY..', '...Y...', '...Y...'];
  const PALS = [
    { P: '#ff8fb8', L: '#ffd0e2', D: '#b6457a' }, { P: '#ff8fb8', L: '#ffd0e2', D: '#b6457a' }, { P: '#ff8fb8', L: '#ffd0e2', D: '#b6457a' },
    { P: '#ff9a9a', L: '#ffd3d3', D: '#b84b5a' }, { P: '#c9a8ff', L: '#eadcff', D: '#7a5aa8' }, { P: '#ffe27a', L: '#fff6c4', D: '#c79a1e' }
  ];
  const heartSVGs = PALS.map((p) => pxSvg(HEART, p));
  const starSVGs = ['#ffe27a', '#ffffff', '#ffc3db', '#c9a8ff'].map((c) => pxSvg(STAR, { Y: c, W: '#ffffff' }));

  function burst(container, x, y, n = 8, spread = 110, opts = {}) {
    if (!container) return;
    const reduced = isReduced();
    for (let i = 0; i < n; i++) {
      const h = document.createElement('span');
      h.className = 'pheart';
      h.innerHTML = (opts.stars && Math.random() < opts.stars) ? pick(starSVGs) : pick(heartSVGs);
      h.style.left = typeof x === 'number' ? x + 'px' : x;
      h.style.top = typeof y === 'number' ? y + 'px' : y;
      const a = -Math.PI * (0.1 + Math.random() * 0.8);
      const d = spread * (0.5 + Math.random() * 0.8);
      const w = 14 + Math.random() * 14;
      h.style.width = w + 'px'; h.style.height = w * 0.91 + 'px';
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d - 20;
      h.style.setProperty('--dx', dx + 'px'); h.style.setProperty('--dy', dy + 'px');
      h.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
      if (reduced) {
        h.classList.add('static'); h.style.marginLeft = dx * 0.5 + 'px'; h.style.marginTop = dy * 0.5 + 'px';
        setTimeout(() => h.remove(), 1500);
      } else {
        h.style.animationDelay = i * 70 + 'ms';
        h.addEventListener('animationend', () => h.remove());
      }
      container.appendChild(h);
    }
  }

  // slow ambient hearts that float up inside a container; returns a stop function
  function ambient(container, every = 1400) {
    if (!container || isReduced()) return () => {};
    const id = setInterval(() => {
      burst(container, (10 + Math.random() * 80) + '%', (70 + Math.random() * 25) + '%', 1, 70);
    }, every);
    return () => clearInterval(id);
  }

  function floatText(text, anchor) {
    const layer = $('#fx');
    const r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0 };
    const el = document.createElement('div');
    el.className = 'float-text'; el.textContent = text;
    el.style.left = r.left + r.width / 2 + 'px'; el.style.top = Math.max(20, r.top) + 'px';
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
  }

  /* ---------------- server state ---------------- */
  const S = { summary: null, costs: {}, actions: {}, openedThisSession: false };
  const costHTML = (c) => `<b>${fmt(c)}</b> ${kissWord(c)}${String(c).length > 6 ? ' (' + humanNum(c) + ')' : ''}`;

  async function api(path, body) {
    const opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    let res;
    try { res = await fetch('/api' + path, opts); }
    catch (e) { const err = new Error("Can't reach the server. Is LimuLog still running?"); err.network = true; throw err; }
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) { const err = new Error(data.message || 'Something went wrong.'); err.data = data; err.status = res.status; throw err; }
    return data;
  }

  // ---- number display (live counters) ----
  function fit(el) {
    if (!el.isConnected || !el.offsetParent) return;
    el.style.fontSize = '';
    let f = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = f + 'px';
    while (el.scrollWidth > el.clientWidth + 0.5 && f > 9) { f -= 1; el.style.fontSize = f + 'px'; }
  }
  const fitAll = () => $$('.js-balance,.js-reserved,.js-given').forEach(fit);

  function showNumber(el, text, animate) {
    const prev = el.dataset.val;
    el.dataset.val = text;
    clearInterval(el._scr);
    if (!animate || prev === undefined || prev === text || isReduced()) { el.textContent = text; fit(el); return; }
    // little odometer scramble on the digits that changed
    let first = 0; while (first < text.length && prev[first] === text[first]) first++;
    let frame = 0; const total = 12;
    el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
    el._scr = setInterval(() => {
      frame++;
      let out = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (i < first || ch === ',' || frame >= total - Math.max(0, (text.length - i) * 0.25 - 1)) out += ch;
        else out += Math.floor(Math.random() * 10);
      }
      el.textContent = out;
      if (frame >= total) { clearInterval(el._scr); el.textContent = text; }
      fit(el);
    }, 45);
  }

  function applySummary(sum, animate) {
    if (!sum || sum.balance === undefined) return;
    S.summary = sum;
    $$('.js-balance').forEach((el) => showNumber(el, fmt(sum.balance), animate));
    $$('.js-reserved').forEach((el) => showNumber(el, fmt(sum.reserved), animate));
    $$('.js-given').forEach((el) => showNumber(el, fmt(sum.redeemedTotal), animate));
    $$('.js-owed').forEach((el) => showNumber(el, fmt(sum.realLifeOwed), animate));
    $$('.js-done').forEach((el) => showNumber(el, sum.activitiesDone + ' / ' + sum.activitiesTotal, false));
  }

  function refreshCards() {
    if (!S.summary) return;
    $$('[data-tag]').forEach((tag) => {
      const id = tag.dataset.tag;
      if (id === 'adventure') {
        const d = S.summary.adventureDone, t = S.summary.adventureTotal;
        tag.classList.toggle('done', t > 0 && d === t); tag.textContent = t > 0 && d === t ? 'Done' : d + '/' + t; return;
      }
      const a = S.actions[id]; if (!a) return;
      tag.classList.toggle('done', a.redeemed);
      tag.textContent = a.redeemed ? 'Done' : (id === 'real_life' ? fmt(a.cost) + ' kisses' : 'To do');
    });
  }

  async function loadState() {
    const [bal, act] = await Promise.all([api('/balance'), api('/actions')]);
    S.costs = bal.costs;
    S.actions = {}; act.actions.forEach((a) => { S.actions[a.id] = a; });
    applySummary(bal, false);
    refreshCards();
  }

  async function redeemOnServer(id) {
    // Returns {ok:true, resp} | {ok:false, already:true, resp} ; throws for real errors
    try {
      const resp = id === 'real_life' ? await api('/reserved-kisses', {}) : await api('/actions/redeem', { actionId: id });
      S.actions[id].redeemed = true;
      applySummary(resp, true); refreshCards();
      return { ok: true, resp };
    } catch (e) {
      if (e.data && e.data.alreadyRedeemed) {
        S.actions[id].redeemed = true; applySummary(e.data, true); refreshCards();
        return { ok: false, already: true, resp: e.data };
      }
      throw e;
    }
  }

  /* ---------------- router ---------------- */
  const cleanups = [];
  const runCleanups = () => { while (cleanups.length) { try { cleanups.pop()(); } catch (_) {} } };
  const views = {};
  const ROUTES = { '': 'home', 'missing-you': 'missing-you', cooking: 'cooking', hug: 'hug', goodnight: 'goodnight', letter: 'letter', talk: 'talk', 'real-life': 'real-life', adventure: 'adventure' };

  function route() {
    const key = location.hash.replace(/^#\/?/, '');
    const name = ROUTES[key] || 'home';
    runCleanups();
    $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
    window.scrollTo(0, 0);
    document.title = name === 'home' ? 'LimuLog' : 'LimuLog';
    if (S.summary) { const v = views[name]; if (v) v(); refreshCards(); }
    requestAnimationFrame(fitAll);
  }


  // Charge an activity ONCE (the server enforces it). Returns {charged:boolean}. Throws on real errors.
  async function chargeOnce(id, anchor) {
    if (S.actions[id].redeemed) return { charged: false };
    const r = await redeemOnServer(id);
    if (r.ok && anchor) floatText('-' + humanNum(r.resp.transaction.amount), anchor);
    return { charged: r.ok };
  }
  function sayInto(el, text) { el.textContent = text; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

  /* ---------------- HOME (single counter) ---------------- */
  const hero = $('#hero'), heroFx = $('#heroFx');
  function playKiss() {
    if (hero.classList.contains('play-kiss')) return;
    hero.classList.add('play-kiss');
    const at = isReduced() ? 50 : 1250;
    setTimeout(() => burst(heroFx, '50%', '40%', 10, 140, { stars: 0.3 }), at);
    setTimeout(() => burst(heroFx, '48%', '42%', 6, 120), at + 450);
    setTimeout(() => hero.classList.remove('play-kiss'), isReduced() ? 200 : 2900);
  }
  hero.addEventListener('click', playKiss);
  hero.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playKiss(); } });
  $('#replayWelcome').addEventListener('click', () => { if (window.LL.showWelcome) window.LL.showWelcome(true); });
  // Opening the website is free: the kiss animation plays, nothing is deducted.
  views.home = () => { if (!S.openedThisSession) { S.openedThisSession = true; setTimeout(playKiss, 500); } };

  /* ---------------- HUG ME (hold to hug) ---------------- */
  (function hugSection() {
    const btn = $('#hugBtn'), fill = $('#hugFill'), label = $('#hugLabel'), msg = $('#hugMsg'), costEl = $('#hugCost'), scene = $('#hugScene');
    const MSGS = ['Sending you the biggest hug.', 'I wish I could hold you right now.', "You're my safest place.", 'A little hug for your heart.'];
    const HOLD = 1400;
    let busy = false, holding = false, raf = 0, t0 = 0, last = '';
    function paint() {
      const a = S.actions.hug;
      label.textContent = a.redeemed ? 'Hold for Another Hug' : 'Hold to Give Me a Hug';
      btn.classList.toggle('again', a.redeemed);
      costEl.innerHTML = a.redeemed ? '<span class="ok">Already given.</span> More hugs are free.' : `A hug takes a moment. It costs ${costHTML(a.cost)}. One time only.`;
    }
    const setFill = (p) => { fill.style.width = (p * 100) + '%'; };
    function tick() {
      if (!holding) return;
      const p = Math.min(1, (performance.now() - t0) / HOLD); setFill(p);
      if (p >= 1) { holding = false; complete(); return; }
      raf = requestAnimationFrame(tick);
    }
    function begin() { if (busy || holding) return; holding = true; t0 = performance.now(); scene.classList.add('holding'); tick(); }
    function cancel() {
      if (!holding) return; holding = false; cancelAnimationFrame(raf); scene.classList.remove('holding'); setFill(0);
      toast('Keep holding... a good hug takes a moment.');
    }
    async function complete() {
      busy = true; scene.classList.remove('holding');
      try {
        const c = await chargeOnce('hug', btn);
        scene.classList.remove('play'); void scene.offsetWidth; scene.classList.add('play');
        burst($('#hugFx'), '50%', '45%', 9, 130);
        setTimeout(() => burst($('#hugFx'), '40%', '40%', 5, 110), 700);
        setTimeout(() => burst($('#hugFx'), '60%', '40%', 5, 110), 1200);
        last = c.charged ? MSGS[0] : pick(MSGS, last); sayInto(msg, last);
        setTimeout(() => scene.classList.remove('play'), isReduced() ? 300 : 2300);
      } catch (e) { toast(e.message); }
      finally { busy = false; setFill(0); paint(); }
    }
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (_) {} begin(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, cancel));
    btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); begin(); } });
    btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') cancel(); });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    views.hug = () => { paint(); msg.textContent = ''; setFill(0); cleanups.push(ambient($('#hugFx'), 900), () => { holding = false; cancelAnimationFrame(raf); scene.classList.remove('holding'); }); };
  })();

  /* ---------------- GOODNIGHT ---------------- */
  (function nightSection() {
    const btn = $('#nightBtn'), msg = $('#nightMsg'), costEl = $('#nightCost'), scene = $('#nightScene');
    const MSGS = ['Sleep tight, my favorite dream.', 'Sweet dreams, my lemon.', 'Close your eyes. I will be there.', 'Goodnight, my love.'];
    let busy = false, last = '';
    function paint() {
      const a = S.actions.goodnight;
      btn.textContent = a.redeemed ? 'Another Goodnight Kiss' : 'Goodnight Kiss'; btn.classList.toggle('again', a.redeemed);
      costEl.innerHTML = a.redeemed ? '<span class="ok">Already given.</span> More goodnights are free.' : `The goodnight kiss costs ${costHTML(a.cost)}. One time only.`;
    }
    btn.addEventListener('click', async () => {
      if (busy) return; busy = true; btn.disabled = true; btn.textContent = 'Tucking you in...';
      scene.classList.add('sleep'); sayInto(msg, 'Shh... close your eyes.');
      burst($('#nightFx'), '45%', '48%', 5, 80);
      await wait(isReduced() ? 300 : 3200);               // the interaction has to finish before any kiss is spent
      try {
        const c = await chargeOnce('goodnight', btn);
        last = c.charged ? MSGS[0] : pick(MSGS, last); sayInto(msg, last);
        burst($('#nightFx'), '50%', '46%', 9, 100, { stars: 0.4 });
        await wait(isReduced() ? 300 : 2600);
      } catch (e) { toast(e.message); msg.textContent = ''; }
      finally { scene.classList.remove('sleep'); btn.disabled = false; busy = false; paint(); }
    });
    views.goodnight = () => {
      paint(); msg.textContent = '';
      const ws = $('#winStars');
      if (!ws.children.length) for (let i = 0; i < 11; i++) {
        const st = document.createElement('i');
        st.style.left = Math.random() * 92 + '%'; st.style.top = Math.random() * 92 + '%';
        st.style.animationDelay = (Math.random() * 2.4).toFixed(2) + 's'; ws.appendChild(st);
      }
      cleanups.push(ambient($('#nightFx'), 2200));
    };
  })();

  /* ---------------- SECRET LETTER ---------------- */
  (function letterSection() {
    const env = $('#envelope'), msg = $('#letterMsg'), costEl = $('#letterCost');
    let busy = false;
    function paint() {
      const a = S.actions.letter;
      costEl.innerHTML = a.redeemed
        ? '<span class="ok">Already opened.</span> You can read it again for free.'
        : `Opening it for the first time costs ${costHTML(a.cost)}.`;
      msg.textContent = a.redeemed ? 'Tap the envelope to read it again.' : 'Tap the envelope.';
    }
    function closePaper(overlay) {
      overlay.remove(); document.body.style.overflow = ''; env.classList.remove('open');
      msg.textContent = 'Tap the envelope to read it again.'; env.focus();
    }
    function openPaper(letter) {
      const overlay = document.createElement('div');
      overlay.className = 'paper-overlay'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = '<div class="paper"><div class="paper-head"></div><div class="paper-body" tabindex="0"></div><button class="paper-close" type="button" aria-label="Close letter">X</button><div class="paper-foot"><button class="btn btn-ghost" type="button">Fold it back up</button></div></div>';
      $('.paper-head', overlay).textContent = letter.title;
      $('.paper-body', overlay).textContent = letter.content; // textContent => always safe
      document.body.appendChild(overlay); document.body.style.overflow = 'hidden';
      const close = () => closePaper(overlay);
      $('.paper-close', overlay).addEventListener('click', close);
      $('.btn', overlay).addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
      overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      $('.paper-close', overlay).focus();
      burst($('#fx'), '50%', '35%', 10, 160);
    }
    env.addEventListener('click', async () => {
      if (busy) return; busy = true;
      try {
        if (!S.actions.letter.redeemed) {
          const r = await redeemOnServer('letter');
          if (r.ok) floatText('-' + humanNum(r.resp.transaction.amount), env);
        }
        const letter = await api('/letter');
        env.classList.add('open'); msg.textContent = '';
        await wait(isReduced() ? 50 : 1100);
        openPaper(letter); paint();
      } catch (e) { toast(e.message); }
      finally { busy = false; }
    });
    views.letter = () => { paint(); env.classList.remove('open'); };
  })();


  /* ---------------- LET'S TALK (a cute phone call) ---------------- */
  (function talkSection() {
    const phone = $('#phone'), btn = $('#talkBtn'), chat = $('#chat'), notif = $('#notif'), costEl = $('#talkCost'), status = $('#callStatus'), timeEl = $('#callTime');
    const LINES = ['I wish you were here.', 'Thinking about your smile.', "You're my favorite notification.", 'Psst... someone loves you.', 'Miss me, sunshine?',
      'One kiss closer to you.', 'Come here, my favorite human.', "You're on my mind. Again.", 'Distance is just a screen between us.'];
    let state = 'ringing', token = 0, secs = 0, timer = 0, busy = false;
    const mmss = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
    function setBtn(text, cls) { btn.textContent = text; btn.className = 'btn call-btn ' + (cls || ''); }
    function paintCost() {
      const a = S.actions.talk;
      costEl.innerHTML = a.redeemed ? '<span class="ok">Already answered once.</span> More calls are free.' : `Answering the first call costs ${costHTML(a.cost)}. One time only.`;
    }
    function addBubble(text) {
      $$('.bub', chat).forEach((b) => b.classList.add('old'));
      const b = document.createElement('div'); b.className = 'bub'; b.textContent = text; chat.appendChild(b);
      while (chat.children.length > 3) chat.removeChild(chat.firstChild);
    }
    function ring() {
      token++; clearInterval(timer); state = 'ringing'; chat.innerHTML = ''; secs = 0; timeEl.textContent = '00:00';
      phone.classList.remove('incall'); phone.classList.add('ringing'); notif.hidden = false;
      status.textContent = 'Berry is calling...'; setBtn(S.actions.talk.redeemed ? 'Answer Berry\'s Call' : 'Answer the Call', S.actions.talk.redeemed ? 'again' : '');
      if (navigator.vibrate && !isReduced()) navigator.vibrate([200, 100, 200]);
      paintCost();
    }
    async function script(my) {
      const lines = ['Hi, my favorite person.'];
      const pool = LINES.slice(); while (lines.length < 4) lines.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      lines.push('Call me when you miss me.');
      for (const line of lines) {
        const t = document.createElement('div'); t.className = 'typing'; t.innerHTML = '<i></i><i></i><i></i>'; chat.appendChild(t);
        await wait(1300); if (my !== token) return; t.remove();
        addBubble(line); burst($('#talkFx'), '50%', '70%', 6, 100);
        await wait(1700); if (my !== token) return;
      }
      status.textContent = 'Berry blew you a kiss. Tap to hang up.';
    }
    async function answer() {
      busy = true; btn.disabled = true;
      try {
        await chargeOnce('talk', btn);               // the one-time cost, only when the call is really answered
        token++; const my = token; state = 'incall';
        phone.classList.remove('ringing'); phone.classList.add('incall'); notif.hidden = true; chat.innerHTML = '';
        status.textContent = 'Connected'; setBtn('Hang Up', 'hangup'); paintCost();
        secs = 0; clearInterval(timer); timer = setInterval(() => { secs++; timeEl.textContent = mmss(secs); }, 1000);
        script(my);
      } catch (e) { toast(e.message); }
      finally { btn.disabled = false; busy = false; }
    }
    function hangup() {
      token++; clearInterval(timer); state = 'ended'; phone.classList.remove('incall', 'ringing');
      status.textContent = 'Call ended ' + mmss(secs); setBtn('Call Berry Again', 'again');
    }
    btn.addEventListener('click', () => {
      if (busy) return;
      if (state === 'ringing') answer(); else if (state === 'incall') hangup(); else ring();
    });
    views.talk = () => {
      ring(); const t = setTimeout(() => {}, 0); clearTimeout(t);
      cleanups.push(() => { token++; clearInterval(timer); phone.classList.remove('ringing', 'incall'); });
    };
  })();

  /* ---------------- REAL-LIFE KISSES ---------------- */
  (function realSection() {
    const btn = $('#realBtn'), msg = $('#realMsg'), costEl = $('#realCost'), ticket = $('#ticket'), jar = $('#jar'), grid = $('#heartGrid'), owner = $('#owner');
    let busy = false, rl = { reserved: '0', given: '0', owed: '0' };
    const nice = (n) => fmt(n);
    function renderJar(freshIndex) {
      const R = Number(rl.reserved), G = Number(rl.given);
      $('#jarGiven').textContent = nice(rl.given); $('#jarSaved').textContent = nice(rl.reserved);
      $('#jarDone').hidden = !(R > 0 && Number(rl.owed) === 0);
      grid.textContent = '';
      if (R <= 200) for (let i = 0; i < R; i++) {
        const c = document.createElement('i'); c.innerHTML = heartSVGs[i % 3 === 0 ? 0 : (i % 3 === 1 ? 3 : 4)];
        if (i < G) c.className = 'given'; if (i === freshIndex) c.className = 'given fresh'; grid.appendChild(c);
      }
    }
    async function load() { try { rl = await api('/reserved-kisses'); } catch (e) { toast(e.message); } }
    function paint() {
      const a = S.actions.real_life, n = fmt(a.cost);
      $('#realBig').textContent = n + ' REAL-LIFE KISSES';
      $('#view-real-life .pixel-h.big').textContent = n + ' Kisses for Real Life';
      if (a.redeemed) {
        ticket.classList.add('saved'); jar.hidden = false; owner.hidden = false; btn.disabled = true; btn.textContent = 'Saved for real life';
        msg.textContent = Number(rl.owed) === 0 && Number(rl.reserved) > 0 ? 'Every single one was delivered.' : 'Your ' + n + ' kisses are already waiting for you.';
        costEl.innerHTML = '<span class="ok">Reserved.</span> They are tracked here, separate from the virtual kisses.';
        renderJar();
      } else {
        ticket.classList.remove('saved'); jar.hidden = true; owner.hidden = true; btn.disabled = false; btn.textContent = 'Save My ' + n + ' Kisses'; msg.textContent = '';
        costEl.innerHTML = `This moves exactly <b>${n}</b> kisses out of your balance and into your real-life jar. One time only.`;
      }
    }
    btn.addEventListener('click', async () => {
      if (busy || S.actions.real_life.redeemed) return; busy = true; btn.classList.add('loading'); btn.disabled = true;
      try {
        const r = await redeemOnServer('real_life');
        if (r.ok) {
          floatText('-' + fmt(r.resp.transaction.amount), btn);
          burst($('#realFx'), '50%', '60%', 14, 170, { stars: 0.3 }); setTimeout(() => burst($('#realFx'), '50%', '55%', 10, 150), 600);
          await load(); paint(); sayInto(msg, fmt(r.resp.transaction.amount) + ' kisses saved. See you soon.');
        } else { await load(); paint(); }
      } catch (e) { toast(e.message); }
      finally { btn.classList.remove('loading'); busy = false; if (!S.actions.real_life.redeemed) btn.disabled = false; }
    });
    $('#ownerBtn').addEventListener('click', async () => {
      const pw = $('#ownerPw');
      try {
        const r = await api('/real-life/give', { password: pw.value }); pw.value = '';
        applySummary(r, true); rl = { reserved: r.reserved, given: r.realLifeGiven, owed: r.realLifeOwed };
        renderJar(Number(rl.given) - 1);
        const left = Number(rl.owed);
        sayInto(msg, left === 0 ? 'That was the last one. I love you.' : 'A real kiss, delivered. ' + left + ' to go.');
        burst($('#realFx'), '50%', '60%', 12, 160, { stars: 0.3 });
      } catch (e) { toast(e.message); }
    });
    views['real-life'] = async () => { paint(); await load(); paint(); cleanups.push(ambient($('#realFx'), 1500)); };
  })();

  /* ---------------- MISSING YOU (maze) ---------------- */
  (function mazeSection() {
    const board = $('#mazeBoard'), canvas = $('#mazeCanvas'), win = $('#mazeWin'), banner = $('#mazeBanner');
    let game = null, claiming = false;

    function paintInfo() {
      const a = S.actions.missing_you;
      $('#mazeCost').innerHTML = a.redeemed ? '<span class="ok">Reward claimed.</span>' : `Reward: ${costHTML(a.cost)} (once)`;
      banner.hidden = !a.redeemed;
      banner.textContent = 'You already found your way back to me! The reward is claimed, so now it is just for fun.';
    }

    async function onWin() {
      win.hidden = false;
      const rew = $('#mazeReward'); rew.textContent = '';
      burst($('#mazeWinFx'), '50%', '45%', 14, 170);
      setTimeout(() => burst($('#mazeWinFx'), '50%', '45%', 10, 150), 700);
      if (claiming) return; claiming = true;
      try {
        if (!S.actions.missing_you.redeemed) {
          const r = await redeemOnServer('missing_you');
          rew.textContent = r.ok ? 'Your reward: ' + fmt(r.resp.transaction.amount) + ' kisses (' + humanNum(r.resp.transaction.amount) + ').' : 'That reward was already claimed. Just for fun this time!';
          if (r.ok) floatText('-' + humanNum(r.resp.transaction.amount), rew);
        } else {
          rew.textContent = 'Reward already claimed. Just for fun this time!';
        }
      } catch (e) {
        rew.textContent = "I couldn't save your reward: " + e.message + ' Play again to try once more.';
      } finally { claiming = false; paintInfo(); }
    }

    function start() {
      if (game) game.destroy();
      win.hidden = true;
      game = window.LimuMaze.mount({
        canvas, board, dpad: $('#dpad'),
        onStep: (n) => { $('#mazeSteps').textContent = 'Steps: ' + n; },
        onBump: () => {
          board.classList.remove('bump'); void board.offsetWidth; board.classList.add('bump');
          if (navigator.vibrate && !isReduced()) navigator.vibrate(12);
        },
        onWin
      });
      window.__maze = game; // handy for testing in the browser console
      cleanups.push(() => { if (game) { game.destroy(); game = null; } });
    }

    $('#mazeAgain').addEventListener('click', () => { start(); canvas.focus({ preventScroll: true }); });
    views['missing-you'] = () => { paintInfo(); start(); };
  })();


  /* ---------------- start ---------------- */
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', () => requestAnimationFrame(fitAll));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);

  window.LL = {
    $, $$, isReduced, fmt, kissWord, humanNum, pick, wait, pxSvg, STAR, HEART, heartSVGs, starSVGs, burst, ambient, floatText, toast,
    S, api, applySummary, refreshCards, redeemOnServer, chargeOnce, costHTML, sayInto, views, cleanups, route, showWelcome: null,
    async start() {
      for (;;) {
        try { await loadState(); break; }
        catch (e) { if (e.status === 401) { location.reload(); return; } toast(e.message); await wait(3000); }
      }
      $('#app').hidden = false; route(); requestAnimationFrame(fitAll);
    }
  };
})();
