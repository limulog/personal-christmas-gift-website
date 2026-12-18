'use strict';
const express = require('express');
const store = require('../database');
const auth = require('../auth');
const router = express.Router();

router.get('/entrance/status', (req, res) => {
  const unlocked = auth.isEntry(req);
  res.json({ unlocked, welcomeSeen: unlocked ? store.isWelcomeSeen() : null });
});
router.post('/entrance', auth.entrance);
router.post('/entrance/logout', auth.entranceLogout);

// Everything below needs the entrance cookie (enforced in server.js)
router.get('/welcome', (req, res) => res.json(store.config.welcome));
router.post('/welcome/seen', (req, res) => { store.markWelcomeSeen(); res.json({ ok: true }); });

module.exports = router;
