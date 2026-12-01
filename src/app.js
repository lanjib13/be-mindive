// ============================================================================
// Mindive — Express App (Integrated: Platform & AI [Role A] + Wellbeing Engine [Role B])
// ============================================================================

import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { getPrisma } from "./lib/prisma.js";
import { loadOpenApiSpec } from "./lib/swagger.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { adminRouter } from "./routes/admin.routes.js";
import { aiRouter } from "./routes/ai.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { baselineRouter } from "./routes/baseline.routes.js";
import { checkinRouter } from "./routes/checkin.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { analysisRouter, insightRouter } from "./routes/insight.routes.js";
import { activitiesRouter, lifestyleRouter } from "./routes/logs.routes.js";
import { meRouter, onboardingRouter } from "./routes/me.routes.js";
import { recoveryRouter } from "./routes/recovery.routes.js";
import { reflectionRouter } from "./routes/reflection.routes.js";
import { supportRouter } from "./routes/support.routes.js";
import { warningRouter } from "./routes/warning.routes.js";

export function createApp() {
  const app = express();
  const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";
  const geminiApiKey = process.env.GEMINI_API_KEY || "";

  app.disable("x-powered-by");
  app.use(
    helmet({
      // Nonaktifkan CSP ketat agar aset & inline script Swagger UI (/api/docs) berjalan normal
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin:
        corsOrigin === "*"
          ? true
          : corsOrigin.split(",").map((item) => item.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // Swagger UI & OpenAPI JSON
  try {
    const openApiSpec = loadOpenApiSpec();
    app.get("/api/openapi.json", (_req, res) => {
      res.json(openApiSpec);
    });
    app.use(
      "/api/docs",
      swaggerUi.serve,
      swaggerUi.setup(openApiSpec, {
        explorer: true,
        customSiteTitle: "Mindive API — Swagger UI",
        swaggerOptions: {
          persistAuthorization: true,
        },
      })
    );
  } catch {
    // Abaikan jika openapi.yml tidak tersedia di environment deploy terpisah
  }

  // Root & /api index
  app.get(["/", "/api"], (_req, res) => {
    res.json({
      service: "mindive-backend",
      version: "1.1.0",
      status: "running",
      swagger_ui: "GET /api/docs",
      health: "GET /api/health",
    });
  });

  // Health check
  app.get("/api/health", async (_req, res) => {
    let database = "ok";
    try {
      await getPrisma().$queryRaw`SELECT 1`;
    } catch {
      database = "error";
    }
    const status = database === "ok" ? "ok" : "degraded";
    res.status(status === "ok" ? 200 : 503).json({
      status,
      version: "1.1.0",
      time: new Date().toISOString(),
      checks: {
        database,
        gemini: geminiApiKey ? "configured" : "unknown",
      },
    });
  });

  // Dev quick-login helper untuk Swagger UI / pengujian lokal (non-production)
  if (process.env.NODE_ENV !== "production") {
    app.post("/api/dev/login", async (req, res) => {
      const { email, password } = req.body ?? {};
      if (!email || !password) {
        return res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "email dan password wajib diisi.",
          },
        });
      }
      const supabaseUrl = process.env.SUPABASE_URL || "";
      const anonKey = process.env.SUPABASE_ANON_KEY || "";
      const tokenRes = await fetch(
        `${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            apikey: anonKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        }
      );
      const data = await tokenRes.json();
      if (!tokenRes.ok) {
        return res.status(401).json({
          error: {
            code: "INVALID_CREDENTIALS",
            message: data?.error_description || data?.msg || "Login gagal.",
          },
        });
      }
      return res.json({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: "Bearer",
        expires_in: data.expires_in,
        user_id: data.user?.id,
        email: data.user?.email,
      });
    });
  }

  // Router Role A — Platform & AI
  app.use("/api/auth", authRouter);
  app.use("/api/me", meRouter);
  app.use("/api/onboarding", onboardingRouter);
  app.use("/api/support", supportRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/ai", aiRouter);

  // Router Role B — Wellbeing Engine (dilindungi requireAuth dari Role A)
  const analysisRateLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    keyPrefix: "analysis",
  });

  app.use("/api/checkins", requireAuth, checkinRouter);
  app.use("/api/activities", requireAuth, activitiesRouter);
  app.use("/api/lifestyle", requireAuth, lifestyleRouter);
  app.use("/api/analysis", requireAuth, analysisRateLimit, analysisRouter);
  app.use("/api/insights", requireAuth, insightRouter);
  app.use("/api/baselines", requireAuth, baselineRouter);
  app.use("/api/warnings", requireAuth, warningRouter);
  app.use("/api/recovery", requireAuth, recoveryRouter);
  app.use("/api/reflections", requireAuth, reflectionRouter);
  app.use("/api/dashboard", requireAuth, dashboardRouter);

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
