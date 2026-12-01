// ============================================================================
// Mindive — Weekly Reflection Routes
// Owner: B · Mount oleh A di routes/index.js: /api/reflections
// Endpoints: GET /weekly, POST /weekly/generate
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import { asyncHandler, parseOrThrow, requireUserId } from "../lib/http.js";
import { reflectionService } from "../services/reflection.service.js";

const weekSchema = z.object({
  week_start: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format week_start harus YYYY-MM-DD.")
    .optional(),
});

export const reflectionRouter = Router();

reflectionRouter.get(
  "/weekly",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(weekSchema, req.query);
    const result = await reflectionService.listWeeklyReflections(userId, query);
    res.json(result);
  })
);

reflectionRouter.post(
  "/weekly/generate",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(weekSchema, req.body ?? {});
    const result = await reflectionService.generateWeeklyReflection(
      userId,
      body
    );
    res.status(201).json(result);
  })
);
