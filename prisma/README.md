# Prisma di Mindive

**Prisma di proyek ini adalah query client, bukan alat migrasi.**

Skema database tetap dikelola `schema.sql` karena memuat objek yang tidak bisa
dinyatakan Prisma: 15 RLS policy, 3 trigger, 4 fungsi `security definer`, dan
foreign key `profiles.id → auth.users(id)`.

---

## 1. Instalasi

```bash
npm install @prisma/client@^7.10.0
npm install -D prisma@^7.10.0 dotenv typescript tsx
```

Salin `.env.example` menjadi `.env`, lalu isi:

```dotenv
# Pooled connection (port 6543) — dipakai Express saat runtime
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Direct connection (port 5432) — hanya untuk perintah administratif manual
DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
```

---

## 2. Perintah yang boleh dijalankan

```bash
npx prisma generate     # menghasilkan Prisma Client (tidak butuh koneksi DB)
npx prisma validate     # memeriksa sintaks schema
npx prisma format       # merapikan schema.prisma
npx prisma studio       # melihat isi tabel secara manual
```

## 3. Perintah yang DILARANG

```bash
npx prisma migrate dev       # ❌ akan menghapus RLS policy & trigger
npx prisma migrate deploy    # ❌ idem
npx prisma db push           # ❌ idem
npx prisma db pull           # ❌ akan menimpa schema.prisma dengan hasil introspeksi
```

Perintah migrasi Prisma membandingkan database dengan `schema.prisma`, lalu
menganggap apa pun yang tidak ada di schema sebagai "harus dihapus". RLS policy,
trigger, dan fungsi admin tidak ada di `schema.prisma` — karena itu semuanya
akan hilang.

**Perubahan skema dilakukan dengan:** edit `schema.sql` → jalankan di Supabase
SQL Editor (atau lewat migration SQL manual) → sesuaikan `prisma/schema.prisma`
→ `npx prisma generate`.

---

## 4. Dua jebakan yang paling sering terjadi

### 4.1 RLS tidak berlaku pada koneksi Prisma

Prisma terhubung sebagai role `postgres` yang punya `BYPASSRLS`. Artinya RLS
**hanya** melindungi akses langsung dari browser memakai anon key.

Setiap query di service layer **wajib** memfilter dengan `userId` dari JWT:

```ts
// ✅ benar
await prisma.dailyCheckin.findMany({
  where: { userId: req.auth.userId },
});

// ❌ salah — membocorkan data semua pengguna
await prisma.dailyCheckin.findMany();

// ❌ salah — userId dari body bisa dipalsukan klien
await prisma.dailyCheckin.findMany({
  where: { userId: req.body.user_id },
});
```

Pola yang disarankan: buat satu helper di `lib/db.ts` yang selalu menyisipkan
`userId`, lalu larang pemakaian `prisma` mentah di service lewat aturan review.

### 4.2 `Decimal` bukan `number`

Kolom `numeric` (`center_value`, `mad`, `band_lower`, `band_upper`,
`current_value`, `sleep_hours`, `base_score`, `effective_score`) dikembalikan
Prisma sebagai objek `Decimal`. `JSON.stringify` akan mengubahnya menjadi
**string**, bukan angka, sehingga kontrak `openapi.yml` dilanggar.

```ts
// ✅ konversi eksplisit
return { ...baseline, centerValue: baseline.centerValue.toNumber() };

// ❌ menghasilkan "3.00" sebagai string
res.json({ baseline });
```

Helper yang disarankan di `lib/serialize.ts`:

```ts
export const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
```

---

## 5. Kalau nanti butuh migrasi Prisma

Prisma 7 punya fitur `tables.external` untuk menandai tabel yang dikelola di
luar Prisma (mis. `auth.users`). Fitur ini **belum dipakai** di v1.0 karena
menambah kompleksitas tanpa manfaat selama `schema.sql` masih menjadi sumber
kebenaran. Untuk kompetisi ini, SQL-first sudah cukup dan lebih aman.

---

## 6. Hubungan dengan dokumen lain

| File | Peran |
|---|---|
| `schema.sql` | **Sumber kebenaran** DDL, RLS, trigger, fungsi |
| `prisma/schema.prisma` | Pemetaan model untuk Prisma Client (tanpa migrasi) |
| `prisma.config.ts` | Lokasi koneksi database (Prisma 7 memindahkannya ke sini) |
| `openapi.yml` | Kontrak HTTP; nilai enum harus sama dengan `schema.sql` |
| `PRD-Mindive.md` | Aturan bisnis dan acceptance criteria |

Bila salah satu berbeda, **`schema.sql` yang menang**, lalu dokumen lain
menyesuaikan.
