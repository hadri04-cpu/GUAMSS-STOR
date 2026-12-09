# Panduan Hosting GUAMSS e-STOR (Railway) — Langkah demi Langkah

Panduan ini menghoskan GUAMSS e-STOR di **Railway** (railway.com): platform awan yang membina aplikasi terus
daripada GitHub, menyediakan PostgreSQL dan memberi alamat HTTPS secara automatik. Tiada pelayan perlu diurus.

> **Sebelum bermula — semak dasar data.** Sistem ini menyimpan data pegawai dan rekod kewangan stor sekolah kerajaan.
> Sahkan dengan pentadbir sekolah / PPD / JPN sama ada data boleh dihoskan di perkhidmatan awan komersial luar negara.

**Anggaran kos:** pelan Hobby USD 5 sebulan (termasuk USD 5 penggunaan); aplikasi + PostgreSQL dicaj ikut penggunaan
sebenar. Untuk sebuah sekolah, jangkakan sekitar USD 5–15 sebulan. Semak harga semasa di https://railway.com/pricing.
Kad debit/kredit diperlukan.

---

## Langkah 1 — Daftar akaun Railway
1. Buka **https://railway.com** → **Login** → **Login with GitHub** (guna akaun `hadri04-cpu`).
2. Pilih pelan **Hobby** dan masukkan maklumat kad.

## Langkah 2 — Cipta projek daripada GitHub
1. Klik **New Project** → **Deploy from GitHub repo**.
2. Jika diminta, klik **Configure GitHub App** dan benarkan Railway mengakses repositori **GUAMSS-STOR**.
3. Pilih **hadri04-cpu/GUAMSS-STOR**.
4. Railway mengesan `Dockerfile` dan mula membina. **Binaan pertama mungkin gagal** kerana pangkalan data belum
   ada — ini normal, teruskan ke langkah 3.

## Langkah 3 — Tambah pangkalan data PostgreSQL
1. Dalam kanvas projek, klik **+ Create** (atau **New**) → **Database** → **PostgreSQL**.
2. Tunggu sehingga kotak **Postgres** berstatus aktif.

## Langkah 4 — Tetapkan pembolehubah (Variables)
1. Klik kotak aplikasi **GUAMSS-STOR** → tab **Variables** → **+ New Variable**.
2. Tambah satu demi satu:

| Nama | Nilai |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (taip tepat begini — Railway akan sambungkan ke pangkalan data) |
| `ADMIN_PASSWORD` | Kata laluan awal Admin yang kuat (min. 8 aksara, huruf + nombor). Simpan di tempat selamat. |
| `COOKIE_SECURE` | `true` |
| `PORT` | `4000` |

## Langkah 5 — Tambah storan kekal (lampiran, logo, sandaran)
1. Klik kanan kotak aplikasi **GUAMSS-STOR** → **Attach Volume** (atau tekan `Ctrl+K`, taip *volume*).
2. **Mount path:** `/data`
3. Simpan. Tanpa langkah ini, fail lampiran, logo dan sandaran akan **hilang** setiap kali aplikasi dikemas kini.

## Langkah 6 — Jana alamat web
1. Klik kotak aplikasi → **Settings** → **Networking** → **Generate Domain**.
2. Jika ditanya port, masukkan **4000**.
3. Anda akan mendapat alamat seperti `https://guamss-stor-production.up.railway.app`.
4. (Pilihan) Dalam **Settings → Region**, pilih rantau Asia Tenggara jika tersedia supaya sistem lebih pantas.

## Langkah 7 — Deploy dan semak
1. Klik **Deploy** (atau **Redeploy**) pada aplikasi.
2. Buka tab **Deployments** → **View Logs**. Tunggu sehingga nampak:
   ```
   Berjalan sebagai pengguna 'node' (uid 1000).
   GUAMSS e-STOR berjalan di http://localhost:4000
   ```
3. Buka alamat web dari langkah 6.

## Langkah 8 — Tetapan awal sistem
1. Log masuk: ID **`admin`**, kata laluan = `ADMIN_PASSWORD`. Sistem akan meminta anda **tukar kata laluan**.
2. **Tetapan Stor:** isi nama sekolah, kementerian, nama & jawatan pegawai stor/pelulus/penerima, muat naik logo sekolah.
3. **Data induk** (Tetapan Stor → tab **Kategori**, **Lokasi**, **Pembekal**, **Jabatan/Unit**, **Senarai Rujukan**):
   tambah kategori stok, lokasi stor, pembekal, jabatan/unit dan jenis penerimaan.
4. **Pengguna:** cipta akaun Penyelaras Stor, kemudian Guru dan AKP (setiap orang akaun sendiri).
5. **Daftar Stok:** masukkan stok satu demi satu atau **Import Excel** (Daftar Stok → Import Excel → **Muat turun templat**).
6. Uji satu aliran penuh: terima stok → guru mohon → Penyelaras lulus → keluar → guru sahkan terima.

> **Jangan** jalankan `seed:demo` di pelayan sebenar — ia memasukkan data contoh.

## Langkah 9 — Sandaran (WAJIB)
* Admin → **Sandaran Data** → **Cipta Sandaran** → **Muat turun**. Lakukan **sekurang-kurangnya seminggu sekali**
  dan simpan salinan di luar Railway (cth. Google Drive sekolah).
* Sebelum membuat perubahan besar (import stok, tutup tahun), buat sandaran dahulu.

---

## Mengemas kini sistem selepas ini
Setiap kali kod baharu ditolak (`git push`) ke cawangan **main** di GitHub, Railway akan membina dan
menggunakan versi baharu secara automatik. Migrasi pangkalan data dijalankan sendiri semasa aplikasi bermula;
data sedia ada tidak terjejas.

## Domain sendiri (pilihan)
Jika sekolah ada domain (cth. `estor.sekolah.edu.my`): **Settings → Networking → Custom Domain**, kemudian tambah
rekod **CNAME** yang ditunjukkan Railway di pengurus DNS domain tersebut.

## Masalah lazim
| Gejala | Penyelesaian |
|---|---|
| Log: `connect ECONNREFUSED` / `getaddrinfo` | `DATABASE_URL` salah atau Postgres belum aktif. Semak langkah 3–4, kemudian **Redeploy**. |
| Log: `Gagal memulakan pelayan` | Baca baris selepasnya; biasanya pembolehubah tiada. Semak langkah 4. |
| Laman tidak dibuka / *Application failed to respond* | Pastikan `PORT=4000` dan port domain ialah 4000 (langkah 4 & 6). |
| Tidak boleh log masuk walaupun kata laluan betul | `COOKIE_SECURE=true` memerlukan alamat **https://** — guna alamat Railway, bukan http. |
| Lampiran/logo hilang selepas kemas kini | Volum belum dipasang di `/data` (langkah 5). |
| Lupa kata laluan Admin | Admin lain boleh set semula. Jika tiada, hubungi pembangun sistem (perlu akses pangkalan data). |

## Alternatif: pelayan sendiri (VPS / pelayan sekolah)
Jika sekolah mempunyai pelayan Linux sendiri dengan Docker, ikut **README.md → Bahagian 8 (Deployment produksi)**:
`cp .env.example .env`, isi kata laluan, `docker compose up -d --build`, dan letakkan di belakang HTTPS (cth. Caddy).
