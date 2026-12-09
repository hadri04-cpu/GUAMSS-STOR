const fs = require('fs');
const config = require('./config');

/**
 * Volum storan awan (cth. Railway/Render) biasanya dipasang sebagai milik root, jadi pengguna biasa
 * tidak boleh menulis lampiran/sandaran. Jika proses bermula sebagai root (dalam Docker), sediakan
 * folder dan tukar pemiliknya, kemudian turunkan keistimewaan kepada pengguna RUN_AS_USER (lalai 'node').
 */
function dropPrivileges() {
  if (!config.isProd || typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const user = process.env.RUN_AS_USER || 'node';
  let uid; let gid;
  try {
    const line = fs.readFileSync('/etc/passwd', 'utf8').split('\n').find((l) => l.startsWith(`${user}:`));
    if (!line) return; // tiada pengguna tersebut (cth. bukan imej Docker rasmi) — kekal seperti asal
    [, , uid, gid] = line.split(':').map((x, i) => (i === 2 || i === 3 ? Number(x) : x));
  } catch { return; }
  for (const dir of [config.uploadDir, config.backupDir]) {
    fs.mkdirSync(dir, { recursive: true });
    const walk = (p) => {
      fs.chownSync(p, uid, gid);
      if (fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p)) walk(`${p}/${f}`);
    };
    walk(dir);
  }
  process.setgid(gid);
  process.setuid(uid);
  console.log(`Berjalan sebagai pengguna '${user}' (uid ${uid}).`);
}
dropPrivileges();
const { createApp } = require('./app');
const { migrate } = require('./migrate');
const { seedBase } = require('./seed');
const { startJobs } = require('./jobs');

(async () => {
  await migrate();
  await seedBase();
  const app = createApp();
  app.listen(config.port, () => console.log(`GUAMSS e-STOR berjalan di http://localhost:${config.port}`));
  startJobs();
})().catch((e) => {
  console.error('Gagal memulakan pelayan:', e);
  process.exit(1);
});
