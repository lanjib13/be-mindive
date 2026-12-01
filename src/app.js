import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.routes.js";
import { meRouter, onboardingRouter } from "./routes/me.routes.js";
import { supportRouter } from "./routes/support.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { aiRouter } from "./routes/ai.routes.js";
import { checkinRouter } from "./routes/checkin.routes.js";
import { activitiesRouter, lifestyleRouter } from "./routes/logs.routes.js";
import { analysisRouter, insightRouter } from "./routes/insight.routes.js";
import { baselineRouter } from "./routes/baseline.routes.js";
import { warningRouter } from "./routes/warning.routes.js";
import { recoveryRouter } from "./routes/recovery.routes.js";
import { reflectionRouter } from "./routes/reflection.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { getPrisma } from "./lib/prisma.js";

export function createApp() {
  const app = express();
  const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";
  const geminiApiKey = process.env.GEMINI_API_KEY || "";
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: corsOrigin === "*" ? true : corsOrigin.split(",").map((item) => item.trim()), credentials: true }));
  app.use(express.json({ limit: "1mb" }));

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
        gemini: geminiApiKey ? "unknown" : "unknown",
      },
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/me", meRouter);
  app.use("/api/onboarding", onboardingRouter);
  app.use("/api/support", supportRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/checkins", checkinRouter);
  app.use("/api/activities", activitiesRouter);
  app.use("/api/lifestyle", lifestyleRouter);
  app.use("/api/analysis", analysisRouter);
  app.use("/api/insights", insightRouter);
  app.use("/api/baselines", baselineRouter);
  app.use("/api/warnings", warningRouter);
  app.use("/api/recovery", recoveryRouter);
  app.use("/api/reflections", reflectionRouter);
  app.use("/api/dashboard", dashboardRouter);

  app.use(errorHandler);
  return app;
}
