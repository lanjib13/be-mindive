// ============================================================================
// Mindive — Local Dev Server Alias for Role B
// Re-export createApp dari src/app.js agar skrip lama & verify-role-b-e2e.js tetap kompatibel.
// ============================================================================

import "dotenv/config";
import { createApp } from "../src/app.js";
import { disconnectPrisma } from "../src/lib/prisma.js";

export function createRoleBDevApp() {
  return createApp();
}

const isDirectRun =
  process.argv[1] && process.argv[1].endsWith("dev-role-b.js");

if (isDirectRun) {
  const port = Number(process.env.PORT || 4000);
  const app = createApp();
  const server = app.listen(port, () => {
    console.log(
      `[mindive-backend] Role B dev server berjalan di http://localhost:${port}/api`
    );
  });

  const shutdown = async () => {
    server.close();
    await disconnectPrisma();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
