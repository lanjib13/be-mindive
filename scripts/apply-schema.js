// ============================================================================
// Mindive — Safe SQL-First Migration Runner (schema.sql -> Supabase)
// Owner: B (D1: Terapkan schema.sql ke Supabase + verifikasi tabel & RLS)
//
// PENTING:
// Jangan pernah jalankan `prisma migrate` / `prisma db push`!
// Skrip ini menjalankan `schema.sql` langsung lewat DIRECT_URL (port 5432)
// agar seluruh 15 tabel, 15 RLS policy, 3 trigger, dan 4 fungsi admin utuh.
// ============================================================================

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, "..", "supabase", "migrations", "20261201000000_init.sql");

async function main() {
  const directUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!directUrl) {
    throw new Error("DIRECT_URL atau DATABASE_URL belum diisi di backend/.env");
  }

  const sql = fs.readFileSync(schemaPath, "utf8");
  const client = new pg.Client({
    connectionString: directUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    console.log("[migrate] Menjalankan SQL-first schema:", path.basename(schemaPath));
    await client.query(sql);

    const tablesRes = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename;
    `);

    const policiesRes = await client.query(`
      SELECT tablename, count(*)::int AS policy_count
      FROM pg_policies
      WHERE schemaname = 'public'
      GROUP BY tablename
      ORDER BY tablename;
    `);

    const triggersRes = await client.query(`
      SELECT event_object_table AS table_name, trigger_name
      FROM information_schema.triggers
      WHERE trigger_schema IN ('public', 'auth')
        AND trigger_name IN (
          'trg_profiles_updated_at',
          'trg_checkins_updated_at',
          'trg_checkins_no_future',
          'trg_activity_updated_at',
          'trg_lifestyle_updated_at',
          'trg_plan_updated_at',
          'trg_content_updated_at',
          'on_auth_user_created'
        )
      ORDER BY table_name, trigger_name;
    `);

    const funcsRes = await client.query(`
      SELECT routine_name
      FROM information_schema.routines
      WHERE routine_schema = 'public'
        AND routine_name IN (
          'is_admin',
          'set_updated_at',
          'reject_future_checkin',
          'handle_new_user',
          'admin_overview',
          'admin_user_directory',
          'admin_daily_aggregate',
          'admin_activity_distribution'
        )
      ORDER BY routine_name;
    `);

    const rlsEnabledCount = tablesRes.rows.filter((r) => r.rowsecurity).length;
    console.log(`[migrate] Tabel public: ${tablesRes.rows.length} (RLS aktif: ${rlsEnabledCount})`);
    console.log(`[migrate] Tabel ber-policy: ${policiesRes.rows.length}`);
    console.log(`[migrate] Trigger terverifikasi: ${triggersRes.rows.length}`);
    console.log(`[migrate] Fungsi terverifikasi: ${funcsRes.rows.length}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[migrate] GAGAL:", err.message);
  process.exit(1);
});
