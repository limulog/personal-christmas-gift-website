'use strict';
const express = require('express');
const store = require('../database');
const auth = require('../auth');
const router = express.Router();

const fail = (res, e) => {
  if (e instanceof store.RedeemError) {
    return res.status(e.status).json({ ok: false, error: e.code, message: e.message, alreadyRedeemed: e.code === 'ALREADY_REDEEMED', ...store.getSummary() });
  }
  console.error(e);
  res.status(500).json({ ok: false, error: 'SERVER', message: 'Something went wrong. Please try again.' });
};

router.get('/reserved-kisses', (req, res) => {
  res.json({ ...store.getReserved(), configured: store.getCost('real_life').toString() });
});

// Saves the real-life kisses (exactly once). Same accounting path as every other redemption.
router.post('/reserved-kisses', (req, res) => {
  try {
    const tx = store.redeem('real_life');
    res.json({ ok: true, alreadyRedeemed: false, transaction: tx, ...store.getSummary() });
  } catch (e) { fail(res, e); }
});

// Berry marks a real-life kiss as delivered. Needs the OWNER password, so Limu cannot tick them off herself.
router.post('/real-life/give', (req, res) => {
  const chk = auth.checkOwnerPassword(req);
  if (!chk.ok) return res.status(chk.status).json({ ok: false, message: chk.message });
  try {
    const rl = store.giveRealLife(1);
    res.json({ ok: true, ...store.getSummary(), realLife: rl });
  } catch (e) { fail(res, e); }
});

module.exports = router;
