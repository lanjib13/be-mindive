// ============================================================================
// Mindive — Express Application Setup
// ============================================================================

import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { loadOpenApiSpec } from "./lib/swagger.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRouter } from "./routes/index.js";

function parseCorsOrigins(rawOrigin) {
  if (!rawOrigin || rawOrigin === "*") return true;
  return rawOrigin.split(",").map((item) => item.trim());
}

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: parseCorsOrigins(process.env.CORS_ORIGIN || "https://mindive.vercel.app"),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // Swagger UI & OpenAPI JSON
  try {
    const openApiSpec = loadOpenApiSpec();
    app.get("/api/openapi.json", (_req, res) => res.json(openApiSpec));
    app.use(
      "/api/docs",
      swaggerUi.serve,
      swaggerUi.setup(openApiSpec, {
        explorer: true,
        customSiteTitle: "Mindive API — Swagger UI",
        swaggerOptions: { persistAuthorization: true },
      })
    );
  } catch {
    // Abaikan jika openapi.yml tidak ada di environment deploy terpisah
  }

  // Root & /api info
  app.get(["/", "/api"], (_req, res) => {
    res.json({
      service: "mindive-backend",
      version: "1.1.0",
      status: "running",
      swagger_ui: "/api/docs",
      health: "/api/health",
    });
  });

  // Mount seluruh API routes (Role A + Role B)
  app.use("/api", apiRouter);

  // 404 fallback
  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Endpoint tidak ditemukan.",
        details: {},
      },
    });
  });

  app.use(errorHandler);
  return app;
}
