const { Pool, types } = require('pg');
const config = require('./config');

// NUMERIC -> Number (cukup tepat untuk kuantiti/nilai stor sekolah), DATE -> 'YYYY-MM-DD'
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => parseInt(v, 10));

const pool = new Pool({ connectionString: config.databaseUrl, max: 15 });

async function query(text, params) {
  return pool.query(text, params);
}

/** Jalankan fungsi dalam satu transaksi pangkalan data. Ulang jika berlaku konflik serialisasi/deadlock. */
async function tx(fn, { retries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if ((err.code === '40001' || err.code === '40P01') && attempt < retries) continue;
      throw err;
    } finally {
      client.release();
    }
  }
}

module.exports = { pool, query, tx };
