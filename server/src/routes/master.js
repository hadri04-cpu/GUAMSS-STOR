/** Data induk: kategori, lokasi, pembekal, jabatan/unit, senarai rujukan (unit, jenis terimaan, dsb.) */
const express = require('express');
const { query, tx } = require('../db');
const { requireRole, requireAuth } = require('../middleware/auth');
const { str, int } = require('../validate');
const { notFound, conflict } = require('../errors');
const { audit } = require('../services/audit');

const router = express.Router();

const ENTITIES = {
  categories: { table: 'stock_categories', order: 'code', fields: { code: ['Kod kategori', true, 30], name: ['Nama kategori', true, 150], description: ['Keterangan', false, 1000] }, roles: ['ADMIN', 'PENYELARAS'], inUse: 'SELECT 1 FROM stock_items WHERE category_id=$1 AND deleted_at IS NULL LIMIT 1' },
  locations: { table: 'stock_locations', order: 'name', fields: { name: ['Lokasi', true, 150], warehouse: ['Gudang/Seksyen', false, 100] }, roles: ['ADMIN', 'PENYELARAS'], inUse: 'SELECT 1 FROM stock_items WHERE location_id=$1 AND deleted_at IS NULL LIMIT 1' },
  suppliers: { table: 'suppliers', order: 'name', fields: { name: ['Nama pembekal', true, 200], reg_no: ['No. pendaftaran', false, 60], address: ['Alamat', false, 1000], phone: ['Telefon', false, 40], email: ['E-mel', false, 150] }, roles: ['ADMIN', 'PENYELARAS'] },
  departments: { table: 'departments', order: 'name', fields: { name: ['Nama jabatan/unit', true, 150] }, roles: ['ADMIN'], inUse: 'SELECT 1 FROM users WHERE department_id=$1 AND deleted_at IS NULL LIMIT 1' },
};

for (const [key, ent] of Object.entries(ENTITIES)) {
  router.get(`/${key}`, requireAuth, async (req, res) => {
    const all = req.query.all === '1';
    const { rows } = await query(`SELECT * FROM ${ent.table} WHERE deleted_at IS NULL ${all ? '' : 'AND is_active'} ORDER BY ${ent.order}`);
    res.json(rows);
  });

  const parse = (b) => {
    const out = {};
    for (const [f, [label, req, max]] of Object.entries(ent.fields)) out[f] = str(b[f], label, { required: req, max });
    return out;
  };

  router.post(`/${key}`, requireRole(...ent.roles), async (req, res) => {
    const d = parse(req.body);
    const cols = Object.keys(d);
    const row = await tx(async (c) => {
      try {
        const { rows } = await c.query(
          `INSERT INTO ${ent.table}(${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
          cols.map((k) => d[k]));
        await audit(c, req, { action: 'TAMBAH', entity: ent.table, entityId: rows[0].id, after: rows[0] });
        return rows[0];
      } catch (e) {
        if (e.code === '23505') throw conflict('Rekod dengan maklumat yang sama telah wujud');
        throw e;
      }
    });
    res.status(201).json(row);
  });

  router.put(`/${key}/:id`, requireRole(...ent.roles), async (req, res) => {
    const id = int(req.params.id, 'ID', { required: true });
    const d = parse(req.body);
    const isActive = req.body.is_active !== false;
    const cols = Object.keys(d);
    await tx(async (c) => {
      const { rows: [before] } = await c.query(`SELECT * FROM ${ent.table} WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, [id]);
      if (!before) throw notFound();
      try {
        const { rows: [after] } = await c.query(
          `UPDATE ${ent.table} SET ${cols.map((k, i) => `${k}=$${i + 2}`).join(', ')}, is_active=$${cols.length + 2} WHERE id=$1 RETURNING *`,
          [id, ...cols.map((k) => d[k]), isActive]);
        await audit(c, req, { action: 'KEMASKINI', entity: ent.table, entityId: id, before, after });
      } catch (e) {
        if (e.code === '23505') throw conflict('Rekod dengan maklumat yang sama telah wujud');
        throw e;
      }
    });
    res.json({ ok: true });
  });

  // Padam lembut (soft delete)
  router.delete(`/${key}/:id`, requireRole(...ent.roles), async (req, res) => {
    const id = int(req.params.id, 'ID', { required: true });
    await tx(async (c) => {
      if (ent.inUse && (await c.query(ent.inUse, [id])).rowCount) throw conflict('Rekod ini masih digunakan dan tidak boleh dipadam. Nyahaktifkan sahaja.');
      const { rows: [before] } = await c.query(`UPDATE ${ent.table} SET deleted_at=now(), is_active=FALSE WHERE id=$1 AND deleted_at IS NULL RETURNING *`, [id]);
      if (!before) throw notFound();
      await audit(c, req, { action: 'PADAM_LEMBUT', entity: ent.table, entityId: id, before });
    });
    res.json({ ok: true });
  });
}

// Senarai rujukan boleh dikonfigurasi
const LOOKUP_TYPES = ['UNIT', 'JENIS_TERIMAAN', 'JENIS_PERGERAKAN', 'KUMPULAN_STOK'];

router.get('/lookups', requireAuth, async (req, res) => {
  const all = req.query.all === '1';
  const { rows } = await query(`SELECT * FROM lookups ${all ? '' : 'WHERE is_active'} ORDER BY type, sort_order, label`);
  const grouped = Object.fromEntries(LOOKUP_TYPES.map((t) => [t, []]));
  for (const r of rows) (grouped[r.type] = grouped[r.type] || []).push(r);
  res.json(grouped);
});

router.post('/lookups', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const type = str(req.body.type, 'Jenis', { required: true });
  if (!LOOKUP_TYPES.includes(type)) throw conflict('Jenis senarai tidak sah');
  const label = str(req.body.label, 'Label', { required: true, max: 150 });
  const code = (str(req.body.code, 'Kod', { max: 60 }) || label).toUpperCase().replace(/\s+/g, '_');
  const sort = int(req.body.sort_order, 'Susunan') || 0;
  try {
    const { rows } = await query('INSERT INTO lookups(type, code, label, sort_order) VALUES ($1,$2,$3,$4) RETURNING *', [type, code, label, sort]);
    await audit(null, req, { action: 'TAMBAH', entity: 'lookups', entityId: rows[0].id, after: rows[0] });
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') throw conflict('Kod telah wujud bagi senarai ini');
    throw e;
  }
});

router.put('/lookups/:id', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const label = str(req.body.label, 'Label', { required: true, max: 150 });
  const { rows: [before] } = await query('SELECT * FROM lookups WHERE id=$1', [id]);
  if (!before) throw notFound();
  const { rows: [after] } = await query('UPDATE lookups SET label=$2, sort_order=$3, is_active=$4 WHERE id=$1 RETURNING *',
    [id, label, int(req.body.sort_order, 'Susunan') || 0, req.body.is_active !== false]);
  await audit(null, req, { action: 'KEMASKINI', entity: 'lookups', entityId: id, before, after });
  res.json({ ok: true });
});

module.exports = router;
