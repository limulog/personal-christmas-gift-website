'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');
const express = require('express');
require('./database'); // creates the DB and tables on first run

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// basic security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'");
  next();
});

app.use(express.json({ limit: '32kb' }));

// API is never cached
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
const auth = require('./auth');
app.use('/api', auth.requireEntry);           // the whole API is behind the secret-date entrance
app.use('/api', require('./routes/entrance'));
app.use('/api', require('./routes/balance'));
app.use('/api', require('./routes/actions'));
app.use('/api', require('./routes/reserved'));
app.use('/api', require('./routes/letters'));
app.use('/api', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ ok: false, message: 'Not found.' }));

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'], maxAge: '1h' }));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));

// JSON errors (bad JSON etc.)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ ok: false, message: err.status === 400 ? 'Bad request.' : 'Something went wrong.' });
});

const PORT = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n  LimuLog is running  ->  http://localhost:${PORT}`);
    console.log(`  Private settings    ->  http://localhost:${PORT}/admin\n`);
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === 'change-me-please') {
      console.log('  Heads up: change ADMIN_PASSWORD in your .env file.\n');
    }
  });
}
module.exports = app;
