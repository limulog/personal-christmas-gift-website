'use strict';
const express = require('express');
const store = require('../database');
const router = express.Router();

router.get('/balance', (req, res) => {
  res.json({ ...store.getSummary(), costs: store.getAllCosts() });
});

router.get('/transactions', (req, res) => {
  const rows = store.getTransactions(50).map(t => ({
    id: t.id, actionId: t.action_id, type: t.action_type, amount: t.amount,
    balanceBefore: t.balance_before, balanceAfter: t.balance_after,
    description: t.description, createdAt: t.created_at
  }));
  res.json({ transactions: rows });
});

module.exports = router;
