// ============================================================================
//  Prisma Config — Mindora Backend (Plain JavaScript)
//  Prisma ORM v7
//
//  Perintah yang AMAN dijalankan:
//     npx prisma generate
//     npx prisma validate
//     npx prisma format
//
//  Perintah yang DILARANG untuk proyek ini:
//     npx prisma migrate dev | migrate deploy | db push | db pull
//  karena skema + RLS + trigger dikelola oleh `schema.sql`.
// ============================================================================

import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
  },

  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
