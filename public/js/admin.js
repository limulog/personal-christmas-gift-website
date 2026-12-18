(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const fmt = (s) => String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const LABELS = { missing_you: 'Missing You', cooking: 'Cooking Together', hug: 'Hug Me', goodnight: 'Goodnight', letter: 'Secret Letter', talk: "Let's Talk" };
  let REAL = 100n;
  let toastT;
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3500); };

  async function api(path, body) {
    const opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    const res = await fetch('/api' + path, opts);
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (!res.ok) { const e = new Error(data.message || 'Something went wrong.'); e.status = res.status; throw e; }
    return data;
  }
  const td = (t) => { const c = document.createElement('td'); c.textContent = t; return c; };

  async function load() {
    const s = await api('/admin/session');
    if (!s.loggedIn) {
      $('#panel').hidden = true; $('#loginBox').hidden = false;
      $('#loginNote').textContent = s.enabled ? 'Only the owner can see this page.' : 'Admin is disabled. Set ADMIN_PASSWORD in your .env file and restart the server.';
      return;
    }
    $('#loginBox').hidden = true; $('#panel').hidden = false;
    const o = await api('/admin/overview');
    REAL = BigInt(o.costs.real_life);
    $('#sBal').textContent = fmt(o.summary.balance); $('#sRes').textContent = fmt(o.summary.reserved) + ' (' + fmt(o.realLife.owed) + ' still owed)'; $('#sGiven').textContent = fmt(o.summary.redeemedTotal);

    const form = $('#costForm'); form.textContent = '';
    Object.keys(LABELS).forEach((id) => {
      const row = document.createElement('div'); row.className = 'cost-row';
      const l = document.createElement('label'); l.textContent = LABELS[id]; l.htmlFor = 'c_' + id;
      const i = document.createElement('input'); i.id = 'c_' + id; i.dataset.id = id; i.value = o.costs[id]; i.inputMode = 'numeric';
      row.append(l, i); form.appendChild(row);
    });
    $('#destJson').value = JSON.stringify(o.destinations, null, 2);
    form.addEventListener('input', econ); $('#initBal').addEventListener('input', econ); $('#destJson').addEventListener('input', econ); econ();
    $('#initBal').value = o.summary.initialBalance; $('#initBal').disabled = o.hasTransactions;
    $('#initNote').textContent = o.hasTransactions ? '(locked after the first kiss)' : '(can be changed until the first kiss)';
    $('#lTitle').value = o.letter.title; $('#lBody').value = o.letter.content;

    const red = $('#redeemed'); red.textContent = '';
    o.actions.forEach((a) => { const c = document.createElement('span'); c.className = 'chipdone' + (a.redeemed ? '' : ' chipopen'); c.textContent = a.title + (a.redeemed ? ' (done ' + new Date(a.redeemedAt).toLocaleString() + ')' : ' (not yet)'); red.appendChild(c); });
    const rs = $('#reserved'); rs.textContent = 'Reserved: ' + fmt(o.realLife.reserved) + '  |  Given: ' + fmt(o.realLife.given) + '  |  Still owed: ' + fmt(o.realLife.owed);
    $('#giveOne').disabled = BigInt(o.realLife.owed) === 0n;

    const t = $('#txTable'); t.textContent = '';
    const head = document.createElement('tr'); ['#', 'When', 'Action', 'Amount', 'Before', 'After'].forEach((h) => { const th = document.createElement('th'); th.textContent = h; head.appendChild(th); }); t.appendChild(head);
    o.transactions.forEach((x) => { const r = document.createElement('tr'); r.append(td(x.id), td(new Date(x.createdAt).toLocaleString()), td(x.actionId), td(fmt(x.amount)), td(fmt(x.balanceBefore)), td(fmt(x.balanceAfter))); t.appendChild(r); });
  }

  function econ() {
    try {
      let t = REAL; document.querySelectorAll('#costForm input').forEach((i) => { t += BigInt(i.value.trim() || '0'); });
      JSON.parse($('#destJson').value).forEach((d) => { t += BigInt(d.reward); });
      const init = BigInt($('#initBal').value.trim() || '0'), diff = t - init;
      $('#econ').textContent = diff === 0n ? 'Economy check: OK. Everything adds up exactly to the initial balance.' : 'Economy check: costs are ' + (diff > 0n ? 'MORE' : 'LESS') + ' than the initial balance by ' + fmt((diff < 0n ? -diff : diff).toString()) + '. They must match exactly to save.';
      $('#econ').style.color = diff === 0n ? '#2b7a4b' : '#c2417a';
    } catch (e) { $('#econ').textContent = 'Economy check: please use whole numbers and valid JSON.'; $('#econ').style.color = '#c2417a'; }
  }
  $('#giveOne').addEventListener('click', async () => { try { await api('/admin/real-life-give', { amount: '1' }); toast('Marked 1 real-life kiss as given.'); load(); } catch (e) { toast(e.message); } });
  $('#loginBtn').addEventListener('click', async () => {
    try { await api('/admin/login', { password: $('#pw').value }); $('#pw').value = ''; await load(); } catch (e) { toast(e.message); }
  });
  $('#pw').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#loginBtn').click(); });
  $('#logoutBtn').addEventListener('click', async () => { await api('/admin/logout', {}); load(); });
  $('#saveCosts').addEventListener('click', async () => {
    const costs = {}; document.querySelectorAll('#costForm input').forEach((i) => { costs[i.dataset.id] = i.value.trim(); });
    const body = { costs }; if (!$('#initBal').disabled) body.initialBalance = $('#initBal').value.trim();
    try { body.destinations = JSON.parse($('#destJson').value); } catch (e) { return toast('The destinations list is not valid JSON.'); }
    if ($('#entPw').value.trim()) body.entrancePassword = $('#entPw').value.trim();
    try { await api('/admin/settings', body); toast('Settings saved.'); $('#entPw').value = ''; load(); } catch (e) { toast(e.message); }
  });
  $('#saveLetter').addEventListener('click', async () => {
    try { await api('/letter', { title: $('#lTitle').value, content: $('#lBody').value }); toast('Letter saved.'); } catch (e) { toast(e.message); }
  });
  $('#resetBtn').addEventListener('click', async () => {
    try { await api('/admin/reset', { password: $('#rPw').value, confirm: $('#rWord').value }); $('#rPw').value = ''; $('#rWord').value = ''; toast('Everything was reset.'); load(); } catch (e) { toast(e.message); }
  });
  load().catch((e) => toast(e.message));
})();
