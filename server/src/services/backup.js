/**
 * Sandaran & pemulihan pangkalan data (format JSON termampat gzip).
 * Fail sandaran mengandungi semua jadual data kecuali sesi log masuk.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pool } = require('../db');
const config = require('../config');

// Susunan mengikut kebergantungan kunci asing
const TABLES = ['roles', 'departments', 'users', 'store_settings', 'lookups', 'financial_periods', 'stock_categories', 'stock_locations',
  'suppliers', 'stock_items', 'stock_opening_balances', 'stock_lots', 'stock_receipts', 'stock_receipt_items', 'stock_requests',
  'stock_request_items', 'stock_approvals', 'stock_issues', 'stock_issue_items', 'stock_adjustments', 'stock_transactions',
  'stock_documents', 'notifications', 'audit_logs', 'document_sequences', 'backups'];

async function createBackup(userId, notes) {
  const client = await pool.connect();
  const data = {};
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    for (const t of TABLES) data[t] = (await client.query(`SELECT * FROM ${t} ORDER BY 1`)).rows;
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const payload = { app: 'GUAMSS e-STOR', format: 1, created_at: new Date().toISOString(), tables: data };
  fs.mkdirSync(config.backupDir, { recursive: true });
  const stamp = new Date(Date.now() + 8 * 3600 * 1000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const fileName = `estor-sandaran-${stamp}-${require('crypto').randomBytes(3).toString('hex')}.json.gz`;
  const buf = zlib.gzipSync(JSON.stringify(payload));
  fs.writeFileSync(path.join(config.backupDir, fileName), buf);
  const { rows: [b] } = await pool.query('INSERT INTO backups(file_name, size_bytes, created_by, notes) VALUES ($1,$2,$3,$4) RETURNING *',
    [fileName, buf.length, userId || null, notes || null]);
  return b;
}

function readBackup(buffer) {
  let json;
  try { json = JSON.parse(zlib.gunzipSync(buffer).toString('utf8')); } catch {
    try { json = JSON.parse(buffer.toString('utf8')); } catch { throw new Error('Fail sandaran tidak sah'); }
  }
  if (!json || json.app !== 'GUAMSS e-STOR' || !json.tables) throw new Error('Fail bukan sandaran GUAMSS e-STOR');
  return json;
}

const JSON_COLS = { stock_approvals: ['snapshot'], stock_documents: ['params'], audit_logs: ['before_data', 'after_data'] };

async function restoreBackup(buffer) {
  const json = readBackup(buffer);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`TRUNCATE ${[...TABLES, 'sessions'].join(', ')} RESTART IDENTITY CASCADE`);
    for (const t of TABLES) {
      const rows = json.tables[t] || [];
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]);
      const jsonCols = JSON_COLS[t] || [];
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const params = [];
        const values = chunk.map((r) => `(${cols.map((col) => {
          const v = r[col];
          params.push(jsonCols.includes(col) && v !== null ? JSON.stringify(v) : v);
          return `$${params.length}`;
        }).join(',')})`).join(',');
        await client.query(`INSERT INTO ${t}(${cols.map((x) => `"${x}"`).join(',')}) VALUES ${values}`, params);
      }
      // set semula jujukan SERIAL
      if (cols.includes('id')) {
        const { rows: seq } = await client.query(`SELECT pg_get_serial_sequence($1, 'id') AS s`, [t]);
        if (seq[0] && seq[0].s) await client.query(`SELECT setval($1, GREATEST((SELECT COALESCE(max(id),0) FROM ${t}), 1))`, [seq[0].s]);
      }
    }
    // COMMIT pada transaksi yang gagal akan menjadi ROLLBACK secara senyap — pastikan ia benar-benar berjaya
    const { command } = await client.query('COMMIT');
    if (command !== 'COMMIT') throw new Error('Pemulihan gagal dan telah dibatalkan');
    return { tables: TABLES.length, created_at: json.created_at };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { createBackup, restoreBackup, readBackup, TABLES };
