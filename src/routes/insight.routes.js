// ============================================================================
// Mindive — Analysis & Insight Routes
// Owner: B · Mount oleh A di routes/index.js:
//   - /api/analysis -> analysisRouter (POST /run)
//   - /api/insights -> insightRouter  (GET /, GET /:id)
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import {
  assertUuid,
  asyncHandler,
  parseOrThrow,
  requireUserId,
} from "../lib/http.js";
import { insightService } from "../services/insight.service.js";
import { INSIGHT_TYPES } from "../types/enums.js";

const runBodySchema = z
  .object({
    force: z.boolean().optional(),
  })
  .optional()
  .default({});

const listQuerySchema = z.object({
  type: z.enum(INSIGHT_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const analysisRouter = Router();
export const insightRouter = Router();

analysisRouter.post(
  "/run",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(runBodySchema, req.body ?? {});
    const result = await insightService.triggerAnalysis(userId, body);
    res.json(result);
  })
);

insightRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(listQuerySchema, req.query);
    const result = await insightService.listInsights(userId, query);
    res.json(result);
  })
);

insightRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const result = await insightService.getInsightById(userId, id);
    res.json(result);
  })
);
