// ============================================================================
// Mindive — Prisma 7 Client (PostgreSQL Adapter for Supabase Pooled Connection)
// Dipakai bersama oleh Developer A (`getPrisma()`) dan Developer B (`prisma`, `disconnectPrisma()`)
// Rujukan: prisma/README.md §4 (BYPASSRLS -> WAJIB filter userId dari JWT!)
// ============================================================================

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

let pool;
let client;

function initClient() {
  if (!client) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
    });
    const adapter = new PrismaPg(pool);
    client = new PrismaClient({ adapter });
  }
  return client;
}

/**
 * Getter singleton PrismaClient (dipakai modul Developer A).
 * @returns {PrismaClient}
 */
export function getPrisma() {
  return initClient();
}

/**
 * Instance singleton PrismaClient (dipakai modul Developer B).
 * @type {PrismaClient}
 */
export const prisma = initClient();

/**
 * Tutup koneksi Prisma & pg Pool saat graceful shutdown.
 */
export async function disconnectPrisma() {
  if (client) {
    await client.$disconnect();
    client = undefined;
  }
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
