/**
 * Data asas (idempotent) dan data demo pilihan.
 *  node src/seed.js          -> data asas sahaja
 *  node src/seed.js --demo   -> data asas + data demo (pengguna & stok contoh, ditandakan DEMO)
 *
 * Nota: Maklumat rasmi (nama pegawai, jawatan dsb.) TIDAK diisi. Admin perlu mengisinya di halaman Tetapan Stor.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool, tx } = require('./db');
const { migrate } = require('./migrate');
const { today } = require('./validate');

const ROLES = [
  ['ADMIN', 'Admin Sistem', 'Mengurus pengguna, konfigurasi, audit log dan sandaran'],
  ['PENYELARAS', 'Penyelaras Stor', 'Mengurus stok, penerimaan, pengeluaran, kelulusan permohonan dan dokumen KEW.PS'],
  ['PENGGUNA', 'Guru / AKP', 'Membuat permohonan stok dan mengesahkan penerimaan'],
];

// Nilai lalai boleh diubah/dinyahaktif oleh Admin di halaman Tetapan
const LOOKUPS = {
  UNIT: ['Unit', 'Buah', 'Batang', 'Kotak', 'Rim', 'Pek', 'Set', 'Botol', 'Helai', 'Gulung', 'Tin', 'Keping', 'Pasang', 'Liter', 'Kilogram'],
  JENIS_TERIMAAN: ['Pembelian', 'Pindahan', 'Sumbangan', 'Pulangan'],
  JENIS_PERGERAKAN: ['Cepat', 'Sederhana', 'Perlahan'],
  KUMPULAN_STOK: ['Alat Tulis', 'Bahan Cetakan', 'Bahan Pembersihan', 'Bahan Elektrik', 'Bahan Komputer', 'Lain-lain'],
};

async function seedBase({ silent = false } = {}) {
  await tx(async (c) => {
    for (const [code, name, desc] of ROLES) {
      await c.query('INSERT INTO roles(code, name, description) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING', [code, name, desc]);
    }
    await c.query(`INSERT INTO store_settings(id, ministry_name, department_name, usage_year)
      VALUES (1, 'KEMENTERIAN PENDIDIKAN MALAYSIA', 'SEKOLAH MENENGAH SAINS GUA MUSANG', $1) ON CONFLICT (id) DO NOTHING`, [parseInt(today().slice(0, 4), 10)]);
    for (const [type, labels] of Object.entries(LOOKUPS)) {
      const { rowCount } = await c.query('SELECT 1 FROM lookups WHERE type=$1 LIMIT 1', [type]);
      if (rowCount) continue;
      let i = 0;
      for (const label of labels) {
        await c.query('INSERT INTO lookups(type, code, label, sort_order) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [type, label.toUpperCase().replace(/\s+/g, '_'), label, i++]);
      }
    }
    const year = parseInt(today().slice(0, 4), 10);
    await c.query(`INSERT INTO financial_periods(year, start_date, end_date) VALUES ($1, make_date($1,1,1), make_date($1,12,31)) ON CONFLICT DO NOTHING`, [year]);

    const { rowCount: users } = await c.query('SELECT 1 FROM users LIMIT 1');
    if (!users) {
      const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url') + '1a';
      const { rows: [r] } = await c.query(`SELECT id FROM roles WHERE code='ADMIN'`);
      await c.query(`INSERT INTO users(username, password_hash, full_name, role_id, must_change_password) VALUES ('admin',$1,'Pentadbir Sistem',$2,TRUE)`,
        [await bcrypt.hash(pw, 12), r.id]);
      if (!silent) {
        console.log('==========================================================');
        console.log(' Akaun Admin pertama dicipta');
        console.log('   ID pengguna : admin');
        console.log(`   Kata laluan : ${process.env.ADMIN_PASSWORD ? '(daripada ADMIN_PASSWORD)' : pw}`);
        console.log(' Sila tukar kata laluan selepas log masuk pertama.');
        console.log('==========================================================');
      }
    }
  });
}

async function seedDemo() {
  const pw = await bcrypt.hash('Demo1234', 12);
  await tx(async (c) => {
    const role = async (code) => (await c.query('SELECT id FROM roles WHERE code=$1', [code])).rows[0].id;
    const dep = async (name) => (await c.query(`INSERT INTO departments(name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name])).rows[0].id;
    const dSains = await dep('Panitia Sains (DEMO)');
    const dPentadbiran = await dep('Pejabat Pentadbiran (DEMO)');
    const users = [
      ['penyelaras', 'Penyelaras Stor (DEMO)', 'Penyelaras Stor', 'GURU', 'PENYELARAS', dPentadbiran],
      ['guru1', 'Guru Contoh Satu (DEMO)', 'Guru Akademik', 'GURU', 'PENGGUNA', dSains],
      ['akp1', 'AKP Contoh (DEMO)', 'Pembantu Tadbir', 'AKP', 'PENGGUNA', dPentadbiran],
    ];
    for (const [u, n, pos, cat, r, d] of users) {
      await c.query(`INSERT INTO users(username, password_hash, full_name, position, staff_category, role_id, department_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (username) DO NOTHING`, [u, pw, n, pos, cat, await role(r), d]);
    }
    for (const [code, name] of [['AT', 'Alat Tulis'], ['BP', 'Bahan Pembersihan'], ['BK', 'Bahan Komputer']]) {
      await c.query('INSERT INTO stock_categories(code, name) VALUES ($1,$2) ON CONFLICT (code) DO NOTHING', [code, name]);
    }
    await c.query(`INSERT INTO stock_locations(name, warehouse) VALUES ('Stor Utama', 'A') ON CONFLICT DO NOTHING`);
    await c.query(`INSERT INTO suppliers(name) SELECT 'Pembekal Contoh (DEMO)' WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name='Pembekal Contoh (DEMO)')`);
  });
  console.log('Data demo dimasukkan. Kata laluan semua akaun demo: Demo1234');
}

module.exports = { seedBase, seedDemo };

if (require.main === module) {
  (async () => {
    await migrate();
    await seedBase();
    if (process.argv.includes('--demo')) {
      await seedDemo();
      await require('./demoData').seedDemoTransactions();
    }
    await pool.end();
  })().catch((e) => { console.error(e); process.exit(1); });
}
