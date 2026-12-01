// ============================================================================
// Mindive — Express App Bootstrap (Role B Wellbeing Engine Routes Mounted)
// Catatan: Saat integrasi penuh dengan Peran A, middleware auth & router milik
// Peran A (/auth, /me, /ai, /support, /admin) dapat ditambahkan di sini.
// ============================================================================

import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { HttpError } from "./lib/http.js";
import { prisma } from "./lib/prisma.js";
import { loadOpenApiSpec } from "./lib/swagger.js";
import { baselineRouter } from "./routes/baseline.routes.js";
import { checkinRouter } from "./routes/checkin.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { analysisRouter, insightRouter } from "./routes/insight.routes.js";
import { activitiesRouter, lifestyleRouter } from "./routes/logs.routes.js";
import { recoveryRouter } from "./routes/recovery.routes.js";
import { reflectionRouter } from "./routes/reflection.routes.js";
import { warningRouter } from "./routes/warning.routes.js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

/**
 * Verifikasi Bearer JWT terhadap Supabase Auth `/auth/v1/user` lalu
 * tempelkan `req.auth` sesuai kontrak BACKEND-SPLIT.md §4.1.
 */
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      throw new HttpError(
        401,
        "UNAUTHORIZED",
        "Header Authorization: Bearer <token> diperlukan."
      );
    }

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      throw new HttpError(
        500,
        "SERVER_MISCONFIGURED",
        "SUPABASE_URL dan SUPABASE_ANON_KEY belum dikonfigurasi."
      );
    }

    const token = match[1];
    const authRes = await fetch(
      `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!authRes.ok) {
      throw new HttpError(
        401,
        "INVALID_TOKEN",
        "Token tidak valid atau kedaluwarsa."
      );
    }

    const supaUser = await authRes.json();
    const [profile, roleRow] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: supaUser.id },
        select: { onboardingCompleted: true },
      }),
      prisma.userRole.findUnique({
        where: { userId: supaUser.id },
        select: { role: true },
      }),
    ]);

    req.auth = {
      userId: supaUser.id,
      email: supaUser.email ?? "",
      role: roleRow?.role === "admin" ? "admin" : "user",
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
    };

    next();
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({
        error: { code: err.code, message: err.message },
      });
    }
    return next(err);
  }
}

export function createApp() {
  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(cors({ origin: process.env.CORS_ORIGIN || true, credentials: true }));
  app.use(express.json({ limit: "1mb" }));

  // Swagger UI & OpenAPI JSON
  const openApiSpec = loadOpenApiSpec();
  app.get("/api/openapi.json", (_req, res) => {
    res.json(openApiSpec);
  });
  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      explorer: true,
      customSiteTitle: "Mindive API — Swagger UI (Role B)",
      swaggerOptions: {
        persistAuthorization: true,
      },
    })
  );

  // Root & /api index agar mudah dicek di browser/Postman
  app.get(["/", "/api"], (_req, res) => {
    res.json({
      service: "mindive-backend",
      role: "B — Wellbeing Engine",
      status: "running",
      swagger_ui: "GET /api/docs",
      openapi_json: "GET /api/openapi.json",
      endpoints: {
        health: "GET /api/health",
        dev_login: "POST /api/dev/login",
        checkins: "/api/checkins",
        activities: "/api/activities",
        lifestyle: "/api/lifestyle",
        baselines: "/api/baselines",
        warnings: "/api/warnings",
        analysis: "POST /api/analysis/run",
        insights: "/api/insights",
        recovery: "/api/recovery",
        dashboard: "GET /api/dashboard/summary?range=14",
        reflections: "/api/reflections/weekly",
      },
    });
  });

  // Health check
  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: "ok",
        service: "mindive-backend",
        version: "1.0.0",
        time: new Date().toISOString(),
        checks: { database: "ok", gemini: "unknown" },
      });
    } catch {
      res.status(503).json({
        status: "degraded",
        service: "mindive-backend",
        version: "1.0.0",
        time: new Date().toISOString(),
        checks: { database: "error", gemini: "unknown" },
      });
    }
  });

  // Helper login lokal untuk pengujian Role B sebelum auth.routes.js dari Peran A digabung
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

    const tokenRes = await fetch(
      `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_ANON_KEY,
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

  // Mount seluruh router milik Peran B (Wellbeing Engine)
  app.use("/api/checkins", requireAuth, checkinRouter);
  app.use("/api/activities", requireAuth, activitiesRouter);
  app.use("/api/lifestyle", requireAuth, lifestyleRouter);
  app.use("/api/baselines", requireAuth, baselineRouter);
  app.use("/api/warnings", requireAuth, warningRouter);
  app.use("/api/analysis", requireAuth, analysisRouter);
  app.use("/api/insights", requireAuth, insightRouter);
  app.use("/api/recovery", requireAuth, recoveryRouter);
  app.use("/api/dashboard", requireAuth, dashboardRouter);
  app.use("/api/reflections", requireAuth, reflectionRouter);

  // 404 fallback
  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Endpoint tidak ditemukan." },
    });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    const status = err?.status || 500;
    const code = err?.code || "INTERNAL_SERVER_ERROR";
    const message =
      status === 500 ? "Terjadi kesalahan pada server." : err.message;
    if (status === 500) {
      console.error("[mindive-backend] Unhandled error:", err.message);
    }
    res.status(status).json({
      error: {
        code,
        message,
        ...(err?.details ? { details: err.details } : {}),
      },
    });
  });

  return app;
}
