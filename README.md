# GUAMSS e-STOR

**Sistem Pengurusan Stor dan Inventori Bersepadu — Sekolah Menengah Sains Gua Musang (GUAMSS)**

Aplikasi web penuh (frontend + backend + pangkalan data) untuk menggantikan pengurusan stok berasaskan Excel:
pendaftaran stok, penerimaan, permohonan oleh Guru/AKP, kelulusan berpusat oleh Penyelaras Stor, pengeluaran,
pengiraan baki & nilai automatik, dokumen KEW.PS, laporan, notifikasi, audit log serta sandaran/pemulihan data.

---

## 1. Teknologi

| Lapisan | Teknologi |
|---|---|
| Antara muka | React 19 + Vite, Tailwind CSS 4, Recharts, ikon Lucide |
| Pelayan API | Node.js 22 + Express 5 |
| Pangkalan data | PostgreSQL 16 (SQL migrasi, kunci asing, indeks, trigger) |
| Pengesahan | Akaun individu, kata laluan bcrypt (kos 12), sesi pelayan (kuki `httpOnly`, `SameSite=Strict`) |
| Dokumen | PDF (PDFKit) & Excel (ExcelJS) dijana di pelayan + pratonton HTML |
| Lampiran | Storan fail tempatan / volum (`UPLOAD_DIR`) |
| Deployment | Docker + docker-compose (app + PostgreSQL) |

## 2. Struktur projek

```
server/
  migrations/001_init.sql   Skema pangkalan data (22+ jadual)
  src/services/stock.js     Enjin pergerakan stok (kunci baris, penilaian PURATA/FIFO, halang baki negatif)
  src/services/ledger.js    Pengiraan kedudukan stok (bawa hadapan, suku tahun, tahunan)
  src/docs/                 Penjana KEW.PS-1/3/4/8/14, 12 laporan, PDF & Excel
  src/routes/               API REST mengikut modul
  test/e2e.test.js          Ujian penerimaan sistem (Seksyen 18)
client/
  src/pages/                Halaman: Dashboard, Stok, Penerimaan, Pengeluaran, Permohonan, Dokumen, Laporan, Tetapan...
  src/components/           Komponen UI (modal pengesahan, jadual, lencana status, paparan dokumen)
```

## 3. Peranan & akses

| Peranan | Akses |
|---|---|
| **Admin Sistem** | Pengguna (tambah/nyahaktif/set semula kata laluan/peranan), konfigurasi sistem, logo, tahun kewangan, audit log, sandaran & pemulihan, lihat semua rekod & laporan |
| **Penyelaras Stor** | Daftar/kemaskini/import stok, kategori & data induk, penerimaan, pengeluaran, pelarasan & pembatalan, semak/lulus/tolak permohonan (termasuk lulus sebahagian), dokumen KEW.PS, laporan, tutup tahun |
| **Guru / AKP** | Katalog stok (tanpa maklumat kewangan), permohonan berbilang stok (draf/hantar), status & sejarah sendiri, notifikasi, sahkan penerimaan, KEW.PS-8 permohonan sendiri |

Kawalan akses dikuatkuasakan di **pelayan** (bukan sekadar menyembunyikan menu).

## 4. Aliran kerja permohonan

`Draf → Dihantar → Dalam Semakan → Diluluskan / Diluluskan Sebahagian / Ditolak → (Menunggu Pengeluaran) → Dikeluarkan → Selesai` (atau `Dibatalkan`)

* Nombor permohonan (`PS-TTTT-NNNNN`) dijana semasa dihantar; Penyelaras menerima notifikasi.
* Baki stok **tidak** berkurang semasa permohonan dihantar atau diluluskan — hanya apabila pengeluaran **disahkan**.
* Status tambahan **"Dikeluarkan"** digunakan antara pengeluaran disahkan dan pengesahan penerimaan oleh pemohon
  (pemohon menerima notifikasi + peringatan berkala).
* "Menunggu Pengeluaran" = pengeluaran disimpan sebagai draf (stok sedang disediakan).
* **Pengeluaran separa:** jika hanya sebahagian kuantiti diluluskan dikeluarkan, permohonan kembali ke status
  *Diluluskan* selepas pemohon mengesahkan penerimaan, supaya baki boleh dikeluarkan kemudian. Penyelaras boleh
  memilih **Tutup Baki** untuk menutup baki yang tidak akan dikeluarkan (permohonan ditandakan *Selesai*).

## 5. Pengiraan stok

* `Baki akhir = Baki awal + Jumlah penerimaan − Jumlah pengeluaran (± pelarasan)`
* Setiap perubahan baki direkod dalam lejar `stock_transactions` (baki & nilai selepas setiap transaksi). Lejar dan audit log
  **dilindungi trigger** — tidak boleh dikemas kini atau dipadam.
* **Kaedah penilaian boleh dikonfigurasi**: *Purata wajaran bergerak* (lalai) atau *FIFO*, pada peringkat stor atau setiap stok.
  Sahkan kaedah dengan tatacara kewangan yang berkuat kuasa.
* Transaksi bertarikh lampau: pengeluaran disemak terhadap baki **pada tarikh itu dan semua tarikh selepasnya** —
  baki tidak boleh negatif pada mana-mana tarikh (bukan sekadar baki hari ini). Kad stok dan sejarah transaksi
  disusun mengikut tarikh transaksi dengan baki berjalan dikira semula.
* Transaksi serentak: baris stok dikunci (`SELECT … FOR UPDATE`), kekangan `CHECK (current_qty >= 0)` sebagai benteng terakhir.
* Transaksi berganda: kunci idempotensi pada penerimaan/pengeluaran/pelarasan (klik dua kali tidak menghasilkan rekod kedua).
* Pembatalan/pembetulan: melalui transaksi pelarasan (`PL-…`) — rekod asal kekal.
* Tutup tahun kewangan: baki akhir direkod sebagai baki bawa hadapan tahun berikutnya; transaksi bertarikh tahun ditutup disekat.

## 6. Dokumen KEW.PS & laporan

* **KEW.PS-1** Borang Terimaan Barang-Barang · **KEW.PS-3** Kad Daftar Stok (termasuk ringkasan suku tahunan)
* **KEW.PS-4** Senarai Daftar Stok · **KEW.PS-8** Borang Permohonan Stok · **KEW.PS-14** Laporan Kedudukan Semasa Stok (termasuk kadar pusingan)
* 12 laporan: daftar stok, baki semasa, penerimaan, pengeluaran, permohonan, stok minimum, stok tidak aktif, nilai stok,
  pergerakan, suku tahunan, tahunan, sejarah transaksi — penapis tarikh/bulan/suku/tahun/kategori/nama stok/unit.
* Semua dokumen: logo sekolah (muat naik di Tetapan), nama sekolah, tahun kewangan, no. rujukan, ruangan tandatangan, tarikh cetakan.
  Format: pratonton, Cetak, PDF, Excel.

> ⚠️ **PENTING:** Susun atur templat KEW.PS dibina berdasarkan medan dalam keperluan sistem. Ia **mesti disahkan berdasarkan
> format rasmi semasa** (Tatacara Pengurusan Stor / pekeliling berkuat kuasa) oleh pegawai bertanggungjawab sebelum digunakan
> untuk urusan rasmi kerajaan. Nama pegawai, jawatan dan maklumat rasmi lain **tidak diisi oleh sistem** — Admin/Penyelaras
> mengisinya di halaman **Tetapan Stor**.

## 7. Menjalankan untuk pembangunan

Keperluan: Node.js 22+, PostgreSQL 14+.

```bash
# 1. Pangkalan data
createdb estor            # atau gunakan DATABASE_URL anda

# 2. Pasang & sediakan
npm run install:all
cp server/.env.example server/.env    # tetapkan DATABASE_URL, ADMIN_PASSWORD
npm --prefix server run seed           # migrasi + data asas + akaun 'admin'
npm run seed:demo                      # (pilihan) akaun & data DEMO — kata laluan Demo1234
                                       #   termasuk 10 stok, transaksi Jan–Dis & 5 permohonan (melalui API sebenar)
                                       #   JANGAN jalankan pada pangkalan data produksi

# 3. Jalankan (dua terminal)
npm run dev:server      # API di http://localhost:4000
npm run dev:client      # UI di http://localhost:5173 (proksi /api ke 4000)
```

Pembolehubah persekitaran pelayan: `DATABASE_URL`, `PORT` (4000), `ADMIN_PASSWORD`, `COOKIE_SECURE`, `UPLOAD_DIR`,
`BACKUP_DIR`, `CLIENT_DIST`, `MAX_UPLOAD_MB`.

Jika `ADMIN_PASSWORD` tidak ditetapkan semasa pangkalan data kosong, kata laluan rawak dicetak dalam log pelayan.
Akaun `admin` wajib menukar kata laluan semasa log masuk pertama.

## 8. Deployment produksi

> 📘 **Panduan langkah demi langkah (Railway, tanpa urus pelayan): [PANDUAN-HOSTING.md](PANDUAN-HOSTING.md)**

```bash
cp .env.example .env      # isi DB_PASSWORD & ADMIN_PASSWORD yang kuat
docker compose up -d --build
```

* Aplikasi di port `4000` — letakkan di belakang proksi HTTPS (Nginx/Caddy/Cloudflare) dan kekalkan `COOKIE_SECURE=true`.
* Data PostgreSQL dalam volum `pgdata`; lampiran & fail sandaran dalam volum `appdata` (`/data`).
* Migrasi pangkalan data dijalankan automatik semasa aplikasi bermula.
* Boleh juga dihoskan di mana-mana platform yang menyokong Docker + PostgreSQL terurus (cth. Render, Railway, Fly.io, VPS).
  Untuk Supabase, gunakan rentetan sambungan PostgreSQL Supabase sebagai `DATABASE_URL`.

**Sandaran:** Admin → *Sandaran Data* (fail JSON termampat). Muat turun dan simpan salinan di luar pelayan.
Pemulihan membuat sandaran keselamatan automatik dahulu dan melog keluar semua pengguna. Sebagai lapisan tambahan,
jadualkan `pg_dump` pada peringkat pelayan pangkalan data.

## 9. Ujian

```bash
createdb estor_test
npm test        # TEST_DATABASE_URL lalai: postgres://estor:estor@localhost:5432/estor_test
```

Ujian (`server/test/e2e.test.js` dan `server/test/regression.test.js`, 23 ujian) dijalankan melalui API HTTP sebenar terhadap PostgreSQL dan meliputi semua keperluan Seksyen 18:

| # | Ujian | Keputusan |
|---|---|---|
| 1–4 | Daftar stok, terima 100, keluar 20, baki = 80 | ✅ |
| 5–6 | Guru mohon; Penyelaras menerima notifikasi | ✅ |
| 7–9 | Lulus (sebahagian 25/30), proses pengeluaran, baki dikemas kini, pemohon sahkan terima | ✅ |
| 10 | Kad stok menunjukkan semua transaksi & baki berjalan | ✅ |
| 11 | KEW.PS-1, 3, 4, 8, 14 (JSON, PDF, Excel) | ✅ |
| 12 | Laporan suku tahunan + 12 laporan (PDF) | ✅ |
| 13 | Akses mengikut peranan, CSRF, nyahaktif pengguna tamatkan sesi, hash kata laluan | ✅ |
| 14 | Audit log (data sebelum/selepas, tidak boleh diubah) | ✅ |
| 15 | Sandaran & pemulihan (termasuk jujukan ID selepas pemulihan) | ✅ |
| + | Stok tidak mencukupi, transaksi berganda, pembatalan, 2 pengguna serentak, tutup tahun | ✅ |
| + | Transaksi bertarikh lampau tidak menghasilkan baki negatif, kad stok ikut tarikh, pengeluaran separa & tutup baki | ✅ |

Aliran UI penuh (log masuk → daftar stok → terima → keluar → mohon → lulus → keluar → sahkan terima) turut diuji dalam
pelayar Chromium (desktop & telefon).

## 10. Nota & had semasa

* Fail rujukan **AUTOSTOR 14 JUN 2024** tidak disertakan dalam repositori semasa pembangunan; struktur dibina berdasarkan
  spesifikasi bertulis. Medan/format boleh diselaraskan selepas fail tersebut disemak.
* Transaksi bertarikh ke belakang dibenarkan (dalam tahun kewangan terbuka); kad stok dipaparkan mengikut urutan rekod.
* Notifikasi adalah dalaman (ikon loceng). Integrasi e-mel boleh ditambah kemudian.
* Lampiran disimpan pada storan fail pelayan; untuk storan awan, lekapkan volum `/data` ke storan berterusan.
