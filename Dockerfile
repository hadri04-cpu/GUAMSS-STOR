# GUAMSS e-STOR — imej produksi (pelayan API + antara muka React)
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=client /app/client/dist /app/client/dist
RUN mkdir -p /data/uploads /data/backups && chown -R node:node /data
ENV UPLOAD_DIR=/data/uploads BACKUP_DIR=/data/backups CLIENT_DIST=/app/client/dist PORT=4000
# Bermula sebagai root hanya untuk menyediakan folder volum storan, kemudian src/index.js
# menukar kepada pengguna 'node' sebelum aplikasi dijalankan (lihat dropPrivileges).
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:${PORT}/api/health || exit 1
CMD ["node", "src/index.js"]
