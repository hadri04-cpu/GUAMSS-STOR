const config = require('./config');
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
