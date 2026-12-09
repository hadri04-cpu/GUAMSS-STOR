const express = require('express');
const { query, tx } = require('../db');
const { requireRole, requireAuth } = require('../middleware/auth');
const { int, str } = require('../validate');
const { conflict, notFound, bad } = require('../errors');
const { audit } = require('../services/audit');
const { positionByItem } = require('../services/ledger');

const router = express.Router();

router.get('/', requireAuth, async (_req, res) => {
  res.json((await query(`SELECT p.*, u.full_name AS closed_by_name FROM financial_periods p LEFT JOIN users u ON u.id=p.closed_by ORDER BY year DESC`)).rows);
});

router.post('/', requireRole('ADMIN'), async (req, res) => {
  const year = int(req.body.year, 'Tahun', { required: true, min: 2000, max: 2100 });
  try {
    const { rows: [p] } = await query(`INSERT INTO financial_periods(year, start_date, end_date) VALUES ($1, make_date($1,1,1), make_date($1,12,31)) RETURNING *`, [year]);
    await audit(null, req, { action: 'TAMBAH_TAHUN_KEWANGAN', entity: 'financial_periods', entityId: p.id, after: p });
    res.status(201).json(p);
  } catch (e) {
    if (e.code === '23505') throw conflict('Tahun kewangan telah wujud');
    throw e;
  }
});

/** Tutup tahun: kira baki akhir setiap stok, rekod sebagai baki bawa hadapan tahun berikutnya, kunci transaksi tahun tersebut. */
router.post('/:year/close', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const year = int(req.params.year, 'Tahun', { required: true });
  const confirmText = str(req.body.confirm, 'Pengesahan');
  if (confirmText !== `TUTUP ${year}`) throw bad(`Taip "TUTUP ${year}" untuk mengesahkan penutupan tahun`);
  const result = await tx(async (c) => {
    const { rows: [p] } = await c.query('SELECT * FROM financial_periods WHERE year=$1 FOR UPDATE', [year]);
    if (!p) throw notFound('Tahun kewangan tidak dijumpai');
    if (p.status === 'DITUTUP') throw conflict('Tahun kewangan telah ditutup');
    const prev = await c.query(`SELECT 1 FROM financial_periods WHERE year < $1 AND status='BUKA'`, [year]);
    if (prev.rowCount) throw conflict('Tutup tahun kewangan terdahulu terlebih dahulu');
    const rows = await positionByItem({ from: `${year}-01-01`, to: `${year}-12-31` });
    for (const r of rows) {
      await c.query(`INSERT INTO stock_opening_balances(item_id, year, qty, value, source) VALUES ($1,$2,$3,$4,'BAWA_HADAPAN')
        ON CONFLICT (item_id, year) DO UPDATE SET qty=EXCLUDED.qty, value=EXCLUDED.value, source='BAWA_HADAPAN'`, [r.id, year + 1, r.close_qty, r.close_value]);
    }
    await c.query(`UPDATE financial_periods SET status='DITUTUP', closed_at=now(), closed_by=$2 WHERE year=$1`, [year, req.user.id]);
    await c.query(`INSERT INTO financial_periods(year, start_date, end_date) VALUES ($1, make_date($1,1,1), make_date($1,12,31)) ON CONFLICT DO NOTHING`, [year + 1]);
    const total = rows.reduce((s, r) => s + r.close_value, 0);
    await c.query('UPDATE store_settings SET usage_year=$1, previous_year_balance=$2 WHERE id=1', [year + 1, total]);
    await audit(c, req, { action: 'TUTUP_TAHUN_KEWANGAN', entity: 'financial_periods', entityId: p.id, refNo: String(year),
      after: { items: rows.length, closing_value: total } });
    return { items: rows.length, closing_value: total };
  });
  res.json({ ok: true, ...result });
});

router.get('/:year/opening-balances', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const year = int(req.params.year, 'Tahun', { required: true });
  res.json((await query(`SELECT b.*, i.name, i.stock_code, i.unit FROM stock_opening_balances b JOIN stock_items i ON i.id=b.item_id
    WHERE b.year=$1 ORDER BY i.name`, [year])).rows);
});

module.exports = router;
