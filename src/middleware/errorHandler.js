import { logger } from "../lib/logger.js";

export function errorHandler(error, _req, res, _next) {
  const status = error.status || 500;
  const code = error.code || "INTERNAL_ERROR";
  if (status >= 500) logger.error("Request failed", { code, message: error.message });

  res.status(status).json({
    error: {
      code,
      message: status === 500 ? "Terjadi kesalahan pada server." : error.message,
      details: error.details || {},
    },
  });
}
