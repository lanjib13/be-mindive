# Mindive Backend — Personal Wellbeing Intelligence API

Backend REST API untuk **Mindive**, aplikasi Personal Wellbeing Intelligence yang menyediakan pencatatan kondisi harian, personal baseline, deteksi pola, early warning, adaptive recovery plan berbasis closed-loop feedback, dan refleksi mingguan.

> **Disclaimer:** Mindive membaca kecenderungan statistik dari catatan pribadi pengguna. Hasil analisis bukan diagnosis medis dan bukan klaim sebab-akibat.

---

## Tech Stack

- **Runtime:** Node.js (v22+ / v24+, ESM JavaScript murni)
- **Framework:** Express + Zod + Helmet + CORS
- **Database & Auth:** Supabase (PostgreSQL + Row Level Security + Auth)
- **ORM / Query Client:** Prisma ORM v7 (`@prisma/client` + `@prisma/adapter-pg`)
- **API Docs:** Swagger UI (`swagger-ui-express` + `openapi.yml`)
- **Testing:** Vitest + integrasi E2E live

---

## Prasyarat

- Node.js `>= 20` (disarankan `v24+`)
- Akun & proyek Supabase PostgreSQL (pooled connection port `6543` & direct connection port `5432`)

---

## Instalasi & Menjalankan Lokal

### 1. Instal dependensi

```bash
npm install
```

### 2. Konfigurasi Environment Variables

Buat file `.env` di root folder `backend/` dengan variabel berikut:

```dotenv
# Server
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000

# Supabase
SUPABASE_URL="https://<project-ref>.supabase.co"
SUPABASE_ANON_KEY="<anon-key>"
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"

# Database (Prisma 7)
# Pooled connection (port 6543) untuk runtime Express
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true"
# Direct connection (port 5432) untuk migrasi SQL-first
DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"

# Wellbeing Engine Thresholds (dapat dikalibrasi tanpa ubah kode)
ENGINE_MIN_SAMPLE=7
ENGINE_WINDOW_DAYS=28
WARNING_COOLDOWN_DAYS=7
```

### 3. Terapkan Skema Database (SQL-First) & Generate Prisma Client

```bash
npm run db:migrate
npm run prisma:generate
```

> **Penting (Aturan Prisma):**  
> Prisma di proyek ini **hanya dipakai sebagai query client**, bukan alat migrasi.  
> **JANGAN menjalankan** `npx prisma migrate dev`, `prisma migrate deploy`, `prisma db push`, atau `prisma db pull` karena akan menghapus 15 RLS policy, trigger (`handle_new_user`, `reject_future_checkin`, `set_updated_at`), dan fungsi `security definer` di Supabase. Gunakan `npm run db:migrate` (SQL-first).

### 4. Jalankan Server

```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

Server berjalan di `http://localhost:4000/api` dan **Swagger UI** tersedia di **`http://localhost:4000/api/docs`**.

---

## Struktur Proyek

```text
backend/
├── prisma/
│   ├── schema.prisma          Model Prisma (sinkron dengan schema.sql)
│   └── README.md              Aturan & catatan penggunaan Prisma
├── supabase/
│   └── migrations/            Migrasi SQL-first (tabel, RLS, trigger, fungsi)
├── src/
│   ├── index.js               Entry point server & graceful shutdown
│   ├── app.js                 Express app, Swagger UI, auth middleware, router mounting
│   ├── types/                 Konstanta enum, kontrak engine (JSDoc), katalog rekomendasi
│   ├── lib/                   Prisma 7 adapter, stats (median/MAD/Spearman), serializer, HTTP helper
│   ├── engine/                Inti Wellbeing Engine (baseline, warning, insight, personalization, payload)
│   ├── services/              Business logic & query Prisma (semua wajib filter userId dari JWT)
│   └── routes/                Express routers + validasi Zod
├── scripts/
│   ├── apply-schema.js        Runner migrasi SQL-first ke Supabase
│   ├── seed-user.js           Provision akun demo/admin di Supabase Auth
│   ├── seed-demo.js           Seed 26 hari check-in + eksekusi engine
│   └── verify-role-b-e2e.js   Verifikasi E2E live (CP-1 & CP-2)
└── tests/                     Unit test Vitest (stats, engine, personalization)
```

---

## Ringkasan Endpoint API

Seluruh endpoint di bawah memerlukan header `Authorization: Bearer <supabase_jwt>` (kecuali `/`, `/api`, `/api/health`, `/api/docs`, `/api/openapi.json`, dan `/api/dev/login`).

| Modul | Endpoint | Keterangan |
|---|---|---|
| **System** | `GET /api/health` | Status server & koneksi database |
| **Docs** | `GET /api/docs` · `GET /api/openapi.json` | Swagger UI interaktif & spesifikasi OpenAPI |
| **Check-in** | `POST/GET /api/checkins`, `GET/PATCH/DELETE /api/checkins/:id` | Daily Mind Check (upsert per hari, maks backfill H-3, tolak tanggal masa depan) |
| **Logs** | `GET/POST /api/activities`, `DELETE /api/activities/:id` | Riwayat aktivitas & intensitas (1–3) |
| **Logs** | `GET/POST /api/lifestyle`, `PATCH /api/lifestyle/:id` | Riwayat tidur (`sleep_hours` langkah 0.5) & kebiasaan |
| **Baseline** | `GET /api/baselines`, `POST /api/baselines/recompute` | Personal baseline 28 hari (`median` + `MAD`, append-only) |
| **Analysis** | `POST /api/analysis/run` | Picu eksekusi Wellbeing Engine secara manual |
| **Insight** | `GET /api/insights`, `GET /api/insights/:id` | Pola personal (5 tipe insight) + bukti angka + 3 rekomendasi terpersonalisasi |
| **Warning** | `GET /api/warnings`, `PATCH /api/warnings/:id` | Early warning (`watch`/`alert`), cooldown 7 hari, auto-resolve, acknowledge |
| **Recovery** | `GET /api/recovery/recommendations` | Maks 3 rekomendasi terurut berdasarkan skor personalisasi |
| **Recovery** | `GET/POST /api/recovery/plans`, `PATCH /api/recovery/plans/:id` | Manajemen recovery plan (kedaluwarsa otomatis 72 jam) |
| **Feedback** | `POST /api/recovery/plans/:id/feedback` | Evaluasi hasil plan & pembaruan skor personalisasi closed-loop |
| **Dashboard** | `GET /api/dashboard/summary?range=7\|14\|30` | Streak, status baseline, 3 grafik (mood, energy vs stress, sleep), kartu aktif |
| **Reflection** | `GET /api/reflections/weekly`, `POST /api/reflections/weekly/generate` | Ringkasan & pertanyaan refleksi mingguan |

---

## Arsitektur Wellbeing Engine

1. **Personal Baseline (`R-01..R-03`):** Menghitung `center = median(x)` dan `MAD = median(|x - center|)` dalam window 28 hari. Rentang normal `center ± 1.5 × MAD` dengan lebar minimum `1.0`. Status: `insufficient_data` (`n < 7`), `provisional` (`7–13`), `active` (`>= 14`).
2. **Early Warning (`R-06..R-08`):** Aktif hanya bila baseline `active` dan minimal 3 catatan dalam 7 hari terakhir. Memicu `watch` (3 deviasi searah) atau `alert` (`>= 4` deviasi searah atau rata-rata deviasi `>= 2 × MAD`), menurunkan 1 tingkat saat `MAD > 1.5`, menjaga cooldown 7 hari (kecuali eskalasi `watch` → `alert`), dan auto-resolve saat 3 catatan terakhir kembali dalam band.
3. **Pattern Intelligence (`R-04..R-05`):** Mendeteksi `mood_energy_link`, `stress_sleep_link`, `activity_load_pattern`, `rest_deficit_pattern`, dan `recovery_trend` dengan bahasa observasional bebas klaim kausal/diagnosis.
4. **Adaptive Personalization:** Menyesuaikan urutan 10 katalog rekomendasi berdasarkan feedback pengguna memakai Laplace smoothing (`(helpful - not_helpful) / (total + 2)`), penalti `-0.5` untuk `condition_change = 'worse'`, serta demotion jika `adjustment <= -0.5` (pulih setelah 2 feedback positif beruntun).
5. **Privasi Payload AI:** `EnginePayload` yang disusun untuk penjelasan AI hanya memuat angka terstruktur dan tidak pernah memuat catatan bebas (`note`), `display_name`, atau `email`.

---

## Daftar Perintah NPM

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Jalankan server lokal dengan auto-reload (`node --watch src/index.js`) |
| `npm start` | Jalankan server produksi (`node src/index.js`) |
| `npm run db:migrate` | Terapkan migrasi SQL-first ke Supabase lewat `DIRECT_URL` |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:validate` | Validasi sintaks `prisma/schema.prisma` |
| `npm run seed:user` | Buat/perbarui akun demo di Supabase Auth + profil + role |
| `npm run seed:demo` | Seed 26 hari data check-in demo & jalankan Wellbeing Engine |
| `npm test` | Jalankan seluruh unit test Vitest |
| `npm run verify:e2e` | Jalankan uji integrasi end-to-end ke Supabase live |

---

## Keamanan & Konvensi Penting

- **Filter `userId` Wajib di Service Layer:** Koneksi Prisma memakai role `BYPASSRLS`; seluruh query wajib menyertakan `userId: req.auth.userId` yang berasal dari verifikasi JWT (tidak pernah dari `req.body` atau `req.query`).
- **Konversi `Decimal` ke `number`:** Semua kolom `numeric` PostgreSQL dikonversi lewat `src/lib/serialize.js` sebelum dikirim sebagai JSON.
- **Kredensial:** Jangan pernah meng-commit `.env`.
.