export const fmtMoney = (n) => (n === null || n === undefined || n === '' ? '-' : Number(n).toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const fmtRM = (n) => `RM ${fmtMoney(n)}`;
export const fmtQty = (n) => (n === null || n === undefined || n === '' ? '-' : Number(n).toLocaleString('ms-MY', { maximumFractionDigits: 3 }));
export const fmtDate = (d) => {
  if (!d) return '-';
  const s = String(d).slice(0, 10);
  const [y, m, day] = s.split('-');
  return `${day}/${m}/${y}`;
};
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('ms-MY', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }) : '-');
export const todayStr = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
export const thisYear = () => Number(todayStr().slice(0, 4));
export const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

export const REQUEST_STATUS = {
  DRAF: { label: 'Draf', color: 'slate' },
  DIHANTAR: { label: 'Dihantar', color: 'blue' },
  DALAM_SEMAKAN: { label: 'Dalam Semakan', color: 'indigo' },
  DILULUSKAN: { label: 'Diluluskan', color: 'green' },
  DILULUSKAN_SEBAHAGIAN: { label: 'Diluluskan Sebahagian', color: 'teal' },
  DITOLAK: { label: 'Ditolak', color: 'red' },
  MENUNGGU_PENGELUARAN: { label: 'Menunggu Pengeluaran', color: 'amber' },
  DIKELUARKAN: { label: 'Dikeluarkan – Sila Sahkan', color: 'orange' },
  SELESAI: { label: 'Selesai', color: 'emerald' },
  DIBATALKAN: { label: 'Dibatalkan', color: 'gray' },
};
export const TXN_STATUS = {
  DRAF: { label: 'Draf', color: 'amber' },
  DISAHKAN: { label: 'Disahkan', color: 'green' },
  DIBATALKAN: { label: 'Dibatalkan', color: 'red' },
};
export const LEVEL_STATUS = {
  NORMAL: { label: 'Normal', color: 'green' },
  MENOKOK: { label: 'Paras Menokok', color: 'amber' },
  MINIMUM: { label: 'Bawah Minimum', color: 'orange' },
  HABIS: { label: 'Habis', color: 'red' },
};
export const TXN_TYPE = {
  BAKI_AWAL: 'Baki Awal', TERIMAAN: 'Terimaan', KELUARAN: 'Keluaran', PELARASAN_TAMBAH: 'Pelarasan (+)',
  PELARASAN_KURANG: 'Pelarasan (−)', BATAL_TERIMAAN: 'Batal Terimaan', BATAL_KELUARAN: 'Batal Keluaran',
};
export const ROLE_LABEL = { ADMIN: 'Admin Sistem', PENYELARAS: 'Penyelaras Stor', PENGGUNA: 'Guru / AKP' };
