// ============================================================================
// Mindive — Server Entry Point (`npm run dev` / `npm start`)
// ============================================================================

import "dotenv/config";
import { createApp } from "./app.js";
import { logger } from "./lib/logger.js";
import { disconnectPrisma } from "./lib/prisma.js";


const { PORT, NODE_ENV = "development" } = process.env;
const SHUTDOWN_TIMEOUT_MS = 10_000;

if (!PORT) {
  logger.error("Variabel PORT belum diatur di .env");
  process.exit(1);
}

const app = createApp();
let isShuttingDown = false;

const server = app.listen(Number(PORT), () => {
  const baseUrl = `http://localhost:${PORT}`;
  console.log("");
  console.log("  Mindive Backend — Ready");
  console.log(`  Environment : ${NODE_ENV}`);
  console.log(`  API Base    : ${baseUrl}/api`);
  console.log(`  Health      : ${baseUrl}/api/health`);
  console.log(`  Swagger UI  : ${baseUrl}/api/docs`);
  console.log("");
});

function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n[Mindive] Menutup server (${signal})...`);

  const forceTimer = setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  server.close(async () => {
    try {
      await disconnectPrisma();
      console.log("[Mindive] Server berhenti dengan aman.");
      process.exit(0);
    } catch (err) {
      logger.error("Error during shutdown", { message: err.message });
      process.exit(1);
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
