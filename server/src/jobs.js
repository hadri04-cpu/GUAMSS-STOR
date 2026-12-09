/** Tugas berkala: peringatan pengesahan penerimaan & pembersihan sesi tamat. */
const { pool } = require('./db');
const { notifyUsers } = require('./services/notify');
const { today } = require('./validate');

async function runJobs() {
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
  const { rows } = await pool.query(`SELECT r.id, r.request_no, r.requester_id FROM stock_requests r
    WHERE r.status='DIKELUARKAN' AND r.updated_at < now() - interval '2 days'`);
  for (const r of rows) {
    await notifyUsers(pool, [r.requester_id], {
      type: 'PERINGATAN_PENGESAHAN', title: `Peringatan: sahkan penerimaan ${r.request_no}`,
      message: 'Stok bagi permohonan anda telah dikeluarkan. Sila sahkan penerimaan dalam sistem.',
      link: `/permohonan/${r.id}`, dedupeKey: `remind-${r.id}-${today()}`,
    });
  }
}

function startJobs() {
  const tick = () => runJobs().catch((e) => console.error('Ralat tugas berkala:', e.message));
  setTimeout(tick, 10_000);
  return setInterval(tick, 6 * 3600 * 1000);
}

module.exports = { runJobs, startJobs };
