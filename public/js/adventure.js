/* Our Little Adventure: a real, draggable, auto-rotating 3D globe (globe.gl, self-hosted). Each destination pays its reward once. */
(() => {
  'use strict';
  const LL = window.LL, { $, $$, S, burst, toast, isReduced } = LL;
  let globe = null, starting = null, selected = null, glFailed = false;
  const pins = new Map();

  const list = () => Object.values(S.actions).filter((a) => a.group === 'adventure').map((a) => ({
    key: a.id.replace('adventure:', ''), actionId: a.id, name: a.dest.name, lat: a.dest.lat, lng: a.dest.lng, description: a.dest.description, cost: a.cost, redeemed: a.redeemed
  }));
  const byKey = (k) => list().find((d) => d.key === k);
  const loadScript = (src) => new Promise((res, rej) => {
    if (window.Globe) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('globe script failed'));
    document.head.appendChild(s);
  });
  const webgl = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) { return false; } };

  function pinEl(d) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pin'; b.setAttribute('aria-label', d.name);
    b.innerHTML = LL.heartSVGs[0]; b.style.pointerEvents = 'auto';
    b.addEventListener('click', (e) => { e.stopPropagation(); select(d.key); });
    pins.set(d.key, b); return b;
  }
  function paintPins() { list().forEach((d) => { const p = pins.get(d.key); if (p) { p.classList.toggle('done', d.redeemed); p.classList.toggle('sel', selected === d.key); } }); }

  function paintProgress() {
    const l = list(), done = l.filter((d) => d.redeemed).length;
    $('#tripCount').textContent = done + ' / ' + l.length + ' places' + (done === l.length && l.length ? ' - adventure complete!' : '');
    const chips = $('#destChips'); chips.textContent = '';
    l.forEach((d) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = d.name.split(',')[0];
      b.className = (d.redeemed ? 'done ' : '') + (selected === d.key ? 'sel' : '');
      b.addEventListener('click', () => select(d.key)); chips.appendChild(b);
    });
  }

  function paintPanel() {
    const d = selected && byKey(selected);
    $('#destEmpty').hidden = !!d; $('#destInfo').hidden = !d;
    if (!d) return;
    $('#destName').textContent = d.name; $('#destDesc').textContent = d.description;
    const btn = $('#destBtn');
    $('#destReward').innerHTML = d.redeemed ? '<span class="ok">We already imagined this trip together.</span>' : `Reward: ${LL.costHTML(d.cost)}. One time only.`;
    btn.disabled = d.redeemed; btn.textContent = d.redeemed ? 'We will go together!' : "Let's go together!";
    $('#destMsg').innerHTML = d.redeemed ? 'Added to our travel map! \u2708\uFE0F\u2764\uFE0F' : 'Imagine going here together someday. \u2708\uFE0F\u2764\uFE0F';
  }

  function select(key) {
    const d = byKey(key); if (!d) return;
    selected = key; paintPins(); paintPanel(); paintProgress();
    if (globe) {
      globe.ringsData([d]); globe.controls().autoRotate = false;
      globe.pointOfView({ lat: d.lat, lng: d.lng, altitude: 1.7 }, isReduced() ? 0 : 900);
    }
    $('#destPanel').scrollIntoView({ behavior: isReduced() ? 'auto' : 'smooth', block: 'nearest' });
  }
  function deselect() {
    selected = null; paintPins(); paintPanel(); paintProgress();
    if (globe) { globe.ringsData([]); globe.controls().autoRotate = !isReduced(); }
  }

  async function go() {
    const d = selected && byKey(selected); if (!d || d.redeemed) return;
    const btn = $('#destBtn'); btn.disabled = true; btn.classList.add('loading');
    try {
      const c = await LL.chargeOnce(d.actionId, btn);
      burst($('#scrapFx'), '50%', '30%', 8, 120, { stars: 0.5 });
      if (globe) globe.ringsData([byKey(selected)]);
      LL.refreshCards(); paintPins(); paintPanel(); paintProgress();
      if (c.charged) toast(S.summary.adventureDone === S.summary.adventureTotal ? 'Our Little Adventure is complete! Every place is on our map.' : d.name.split(',')[0] + ' is on our travel map!');
    } catch (e) { toast(e.message); paintPanel(); }
    finally { btn.classList.remove('loading'); }
  }

  async function startGlobe() {
    if (globe || glFailed) return;
    if (starting) return starting;
    starting = (async () => {
      const wrap = $('#globeWrap'), fb = $('#globeFallback');
      try {
        if (!webgl()) throw new Error('no webgl');
        await loadScript('/vendor/globe.gl.min.js');
        const g = window.Globe()(wrap)
          .width(wrap.clientWidth).height(wrap.clientHeight).backgroundColor('rgba(0,0,0,0)')
          .globeImageUrl('/vendor/earth-day.jpg').showAtmosphere(true).atmosphereColor('#ffb3d1').atmosphereAltitude(0.2)
          .htmlElementsData(list()).htmlLat('lat').htmlLng('lng').htmlAltitude(0.015).htmlElement(pinEl)
          .ringsData([]).ringLat('lat').ringLng('lng').ringColor(() => (t) => `rgba(255,143,184,${1 - t})`).ringMaxRadius(6).ringPropagationSpeed(2.5).ringRepeatPeriod(900);
        try { const m = g.globeMaterial(); m.color.set('#f3ebff'); m.emissive.set('#7d6bb5'); m.emissiveIntensity = 0.14; } catch (_) {}
        if (g.htmlElementVisibilityModifier) g.htmlElementVisibilityModifier((el, vis) => { el.style.opacity = vis ? 1 : 0; el.style.pointerEvents = vis ? 'auto' : 'none'; });
        const c = g.controls(); c.autoRotate = !isReduced(); c.autoRotateSpeed = 1.1; c.enableZoom = false; c.enablePan = false;
        g.pointOfView({ lat: 25, lng: 10, altitude: 2.4 }, 0);
        globe = g; window.__globe = g;
        if (window.ResizeObserver) new ResizeObserver(() => { if (wrap.clientWidth) g.width(wrap.clientWidth).height(wrap.clientHeight); }).observe(wrap);
        paintPins();
      } catch (e) { glFailed = true; fb.hidden = false; wrap.hidden = true; }
    })();
    return starting;
  }

  $('#destBtn').addEventListener('click', go);
  $('#destClose').addEventListener('click', deselect);

  LL.views.adventure = () => {
    selected = null; paintPanel(); paintProgress();
    const star = (c) => LL.pxSvg(LL.STAR, { Y: c, W: '#ffffff' });
    $('#stk1').innerHTML = star('#ffd54a'); $('#stk3').innerHTML = star('#b79bf0'); $('#stk2').innerHTML = LL.heartSVGs[0];
    startGlobe().then(() => { if (globe) { globe.resumeAnimation(); globe.ringsData([]); globe.controls().autoRotate = !isReduced(); paintPins(); } });
    LL.cleanups.push(LL.ambient($('#scrapFx'), 1700), () => { if (globe) globe.pauseAnimation(); });
  };
})();
