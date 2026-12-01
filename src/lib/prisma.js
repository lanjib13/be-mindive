// ============================================================================
// Mindive — Prisma 7 Client (PostgreSQL Adapter for Supabase Pooled Connection)
// Rujukan: prisma/README.md §4 (BYPASSRLS -> WAJIB filter userId dari JWT!)
// ============================================================================

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;

const pool = new pg.Pool({
  connectionString,
  max: 10,
});

const adapter = new PrismaPg(pool);

/** @type {PrismaClient} */
export const prisma = new PrismaClient({ adapter });

export async function disconnectPrisma() {
  await prisma.$disconnect();
  await pool.end();
}
