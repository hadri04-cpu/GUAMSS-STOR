const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { loadSession } = require('./middleware/auth');
const { AppError } = require('./errors');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Perlindungan CSRF ringkas: permintaan mengubah data mesti datang daripada aplikasi (header khas + SameSite=Strict cookie)
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('X-Requested-With') !== 'estor') {
      return res.status(403).json({ error: 'Permintaan tidak sah' });
    }
    next();
  });
  app.use('/api', loadSession);

  app.get('/api/health', async (_req, res) => {
    const { pool } = require('./db');
    await pool.query('SELECT 1');
    res.json({ ok: true, app: 'GUAMSS e-STOR' });
  });
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/settings', require('./routes/settings'));
  app.use('/api/master', require('./routes/master'));
  app.use('/api/items', require('./routes/items'));
  app.use('/api/receipts', require('./routes/receipts'));
  app.use('/api/issues', require('./routes/issues'));
  app.use('/api/requests', require('./routes/requests'));
  app.use('/api/adjustments', require('./routes/adjustments'));
  app.use('/api/dashboard', require('./routes/dashboard'));
  app.use('/api/documents', require('./routes/documents'));
  app.use('/api/notifications', require('./routes/notifications'));
  app.use('/api/audit', require('./routes/audit'));
  app.use('/api/periods', require('./routes/periods'));
  app.use('/api/backups', require('./routes/backup'));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Laluan API tidak dijumpai' }));

  // Antara muka (React build)
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  // Pengendali ralat
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: err.message, details: err.details });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Saiz fail melebihi had yang dibenarkan' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Data permintaan tidak sah' });
    if (err.code === '23514') return res.status(409).json({ error: 'Transaksi ditolak: baki stok tidak boleh menjadi negatif' });
    if (err.code === '23505') return res.status(409).json({ error: 'Rekod pendua dikesan' });
    if (err.code === '23503') return res.status(400).json({ error: 'Rujukan data tidak sah' });
    console.error(err);
    res.status(500).json({ error: 'Ralat pelayan. Sila cuba lagi atau hubungi Admin.' });
  });
  return app;
}

module.exports = { createApp };
