import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

try {
  await prisma.profile.count();
  console.log(JSON.stringify({ database: "ok" }));
} catch (error) {
  console.log(JSON.stringify({
    database: "error",
    code: error.code || null,
    message: String(error.message || error).split("\n")[0],
  }));
} finally {
  await prisma.$disconnect();
}
