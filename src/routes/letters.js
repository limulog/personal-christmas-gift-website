'use strict';
const express = require('express');
const store = require('../database');
const { requireAdmin } = require('../auth');
const router = express.Router();

router.get('/letter', (req, res) => {
  const l = store.getLetter();
  res.json({ title: l.title, content: l.content, updatedAt: l.updated_at });
});

// Only the owner (admin) can edit the letter
router.post('/letter', requireAdmin, (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body.content === 'string' ? req.body.content.replace(/\r\n/g, '\n') : '';
  if (!title || title.length > 120) return res.status(400).json({ ok: false, message: 'Title must be 1-120 characters.' });
  if (!content.trim() || content.length > 8000) return res.status(400).json({ ok: false, message: 'Letter must be 1-8000 characters.' });
  store.saveLetter(title, content);
  res.json({ ok: true });
});

module.exports = router;
