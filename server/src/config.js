require('dotenv').config({ quiet: true });
const path = require('path');

module.exports = {
  port: parseInt(process.env.PORT || '4000', 10),
  databaseUrl: process.env.DATABASE_URL || 'postgres://estor:estor@localhost:5432/estor',
  uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'),
  backupDir: process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups'),
  clientDist: process.env.CLIENT_DIST || path.join(__dirname, '..', '..', 'client', 'dist'),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  isProd: process.env.NODE_ENV === 'production',
  maxUploadMb: parseInt(process.env.MAX_UPLOAD_MB || '10', 10),
};
