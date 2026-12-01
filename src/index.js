import "dotenv/config";
import { createApp } from "./app.js";
import { logger } from "./lib/logger.js";

const port = Number(process.env.PORT || 4000);
const app = createApp();
const server = app.listen(port, () => {
  logger.info("Mindive backend started", { port, nodeEnv: process.env.NODE_ENV || "development" });
});

function shutdown(signal) {
  logger.info("Shutdown started", { signal });
  server.close(() => {
    logger.info("Shutdown complete");
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
