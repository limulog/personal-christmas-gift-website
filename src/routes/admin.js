'use strict';
const express = require('express');
const store = require('../database');
const auth = require('../auth');
const router = express.Router();

router.post('/admin/login', auth.login);
router.post('/admin/logout', auth.logout);
router.get('/admin/session', (req, res) => res.json({ loggedIn: auth.isAdmin(req), enabled: !!auth.adminPassword() }));

router.get('/admin/overview', auth.requireAdmin, (req, res) => {
  res.json({
    summary: store.getSummary(),
    costs: store.getAllCosts(),
    actions: store.getActionsList(),
    reserved: store.getReserved(),
    realLife: store.getRealLife(),
    destinations: store.getDestinations(),
    economy: store.currentEconomy(),
    transactions: store.getTransactions(500).map(t => ({
      id: t.id, actionId: t.action_id, type: t.action_type, amount: t.amount,
      balanceBefore: t.balance_before, balanceAfter: t.balance_after, description: t.description, createdAt: t.created_at
    })),
    hasTransactions: store.hasAnyTransaction(),
    letter: store.getLetter()
  });
});

router.post('/admin/settings', auth.requireAdmin, (req, res) => {
  try {
    store.saveSettingsTx(req.body || {});
    res.json({ ok: true, summary: store.getSummary(), costs: store.getAllCosts(), economy: store.currentEconomy() });
  } catch (e) {
    if (e instanceof store.RedeemError) return res.status(e.status).json({ ok: false, message: e.message });
    console.error(e);
    res.status(500).json({ ok: false, message: 'Could not save settings.' });
  }
});

// Mark real-life kisses as given (admin session)
router.post('/admin/real-life-give', auth.requireAdmin, (req, res) => {
  try { res.json({ ok: true, realLife: store.giveRealLife(req.body.amount) }); }
  catch (e) { if (e instanceof store.RedeemError) return res.status(e.status).json({ ok: false, message: e.message }); res.status(500).json({ ok: false, message: 'Could not save.' }); }
});

// Protected reset: needs a logged-in admin session, the password again, and the typed word RESET
router.post('/admin/reset', auth.requireAdmin, (req, res) => {
  const pw = typeof req.body.password === 'string' ? req.body.password : '';
  if (!auth.safeEqual(pw, auth.adminPassword()) || req.body.confirm !== 'RESET') {
    return res.status(403).json({ ok: false, message: 'Password or confirmation word is wrong.' });
  }
  store.resetTx();
  res.json({ ok: true, summary: store.getSummary() });
});

module.exports = router;
