// ============================================================================
// Mindive — Personal Baseline Routes
// Owner: B · Mount oleh A di routes/index.js: /api/baselines
// Endpoints: GET /, POST /recompute
// ============================================================================

import { Router } from "express";
import { asyncHandler, requireUserId } from "../lib/http.js";
import { baselineService } from "../services/baseline.service.js";

export const baselineRouter = Router();

baselineRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const result = await baselineService.getLatestBaselines(userId);
    res.json(result);
  })
);

baselineRouter.post(
  "/recompute",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const result = await baselineService.recomputeBaselines(userId);
    res.json(result);
  })
);
