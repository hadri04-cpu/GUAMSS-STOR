/**
 * Jana nombor rujukan berjujukan, cth. TR-2026-00001.
 * Menggunakan kunci baris supaya dua transaksi serentak tidak mendapat nombor sama.
 */
async function nextNumber(client, prefix, year, pad = 5) {
  const y = year || 0;
  await client.query(
    `INSERT INTO document_sequences(prefix, year, last_no) VALUES ($1,$2,0) ON CONFLICT DO NOTHING`, [prefix, y]);
  const { rows } = await client.query(
    `UPDATE document_sequences SET last_no = last_no + 1 WHERE prefix=$1 AND year=$2 RETURNING last_no`, [prefix, y]);
  const n = String(rows[0].last_no).padStart(pad, '0');
  return y ? `${prefix}-${y}-${n}` : `${prefix}-${n}`;
}

module.exports = { nextNumber };
