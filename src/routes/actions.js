'use strict';
const express = require('express');
const store = require('../database');
const router = express.Router();

router.get('/actions', (req, res) => {
  res.json({ actions: store.getActionsList(), ...store.getSummary() });
});

// The client only says WHICH action. The server decides the cost and does all the maths.
router.post('/actions/redeem', (req, res) => {
  const actionId = req.body && typeof req.body.actionId === 'string' ? req.body.actionId : '';
  try {
    const tx = store.redeem(actionId);
    res.json({ ok: true, alreadyRedeemed: false, transaction: tx, ...store.getSummary() });
  } catch (e) {
    if (e instanceof store.RedeemError) {
      return res.status(e.status).json({
        ok: false, error: e.code, message: e.message,
        alreadyRedeemed: e.code === 'ALREADY_REDEEMED', ...store.getSummary()
      });
    }
    console.error(e);
    res.status(500).json({ ok: false, error: 'SERVER', message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
