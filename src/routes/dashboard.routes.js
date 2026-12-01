// ============================================================================
// Mindive — Wellbeing Dashboard Routes
// Owner: B · Mount oleh A di routes/index.js: /api/dashboard
// Endpoints: GET /summary?range=7|14|30
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import { asyncHandler, parseOrThrow, requireUserId } from "../lib/http.js";
import { dashboardService } from "../services/dashboard.service.js";

const summaryQuerySchema = z.object({
  range: z.coerce
    .number()
    .int()
    .refine((v) => v === 7 || v === 14 || v === 30, {
      message: "range harus salah satu dari 7, 14, atau 30.",
    })
    .default(14),
});

export const dashboardRouter = Router();

dashboardRouter.get(
  "/summary",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(summaryQuerySchema, req.query);
    const result = await dashboardService.getSummary(userId, query.range);
    res.json(result);
  })
);
