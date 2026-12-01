// ============================================================================
// Mindive — Server Entry Point (`npm run dev` / `npm start`)
// ============================================================================

import "dotenv/config";
import { createApp } from "./app.js";
import { disconnectPrisma } from "./lib/prisma.js";

const port = Number(process.env.PORT || 4000);
const app = createApp();

const server = app.listen(port, () => {
  console.log(
    `[mindive-backend] Server berjalan di http://localhost:${port}/api`
  );
  console.log(
    `[mindive-backend] Swagger UI:       http://localhost:${port}/api/docs`
  );
});

async function shutdown(signal) {
  console.log(`[mindive-backend] Menerima ${signal}, menutup server...`);
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
