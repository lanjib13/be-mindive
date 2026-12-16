// ============================================================================
// Mindive — Centralized API Router Mounting
// Rujukan: BACKEND-SPLIT.md §3 (`routes/index.js`)
// ============================================================================

import { Router } from "express";
import { getPrisma } from "../lib/prisma.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/requireAuth.js";

// Role A — Platform & AI
import { adminRouter } from "./admin.routes.js";
import { aiRouter } from "./ai.routes.js";
import { authRouter } from "./auth.routes.js";
import { meRouter, onboardingRouter } from "./me.routes.js";
import { supportRouter } from "./support.routes.js";

// Role B — Wellbeing Engine
import { baselineRouter } from "./baseline.routes.js";
import { checkinRouter } from "./checkin.routes.js";
import { dashboardRouter } from "./dashboard.routes.js";
import { analysisRouter, insightRouter } from "./insight.routes.js";
import { activitiesRouter, lifestyleRouter } from "./logs.routes.js";
import { recoveryRouter } from "./recovery.routes.js";
import { reflectionRouter } from "./reflection.routes.js";
import { warningRouter } from "./warning.routes.js";

export const apiRouter = Router();

// ----------------------------------------------------------------------------
// Health Check
// ----------------------------------------------------------------------------
apiRouter.get("/health", async (_req, res) => {
  const geminiApiKey = process.env.GEMINI_API_KEY || "";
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

// ----------------------------------------------------------------------------
// Dev Quick Login (non-production, untuk pengujian cepat di Swagger UI)
// ----------------------------------------------------------------------------
if (process.env.NODE_ENV !== "production") {
  apiRouter.post("/dev/login", async (req, res, next) => {
    try {
      const { email, password } = req.body ?? {};
      if (!email || !password) {
        return res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "email dan password wajib diisi.",
            details: {},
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
            details: {},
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
    } catch (err) {
      return next(err);
    }
  });
}

// ----------------------------------------------------------------------------
// Role A — Platform & AI Routes
// ----------------------------------------------------------------------------
apiRouter.use("/auth", authRouter);
apiRouter.use("/me", meRouter);
apiRouter.use("/onboarding", onboardingRouter);
apiRouter.use("/support", supportRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/ai", aiRouter);

// ----------------------------------------------------------------------------
// Role B — Wellbeing Engine Routes (dilindungi requireAuth)
// ----------------------------------------------------------------------------
const analysisRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  keyPrefix: "analysis",
});

apiRouter.use("/checkins", requireAuth, checkinRouter);
apiRouter.use("/activities", requireAuth, activitiesRouter);
apiRouter.use("/lifestyle", requireAuth, lifestyleRouter);
apiRouter.use("/analysis", requireAuth, analysisRateLimit, analysisRouter);
apiRouter.use("/insights", requireAuth, insightRouter);
apiRouter.use("/baselines", requireAuth, baselineRouter);
apiRouter.use("/warnings", requireAuth, warningRouter);
apiRouter.use("/recovery", requireAuth, recoveryRouter);
apiRouter.use("/reflections", requireAuth, reflectionRouter);
apiRouter.use("/dashboard", requireAuth, dashboardRouter);
