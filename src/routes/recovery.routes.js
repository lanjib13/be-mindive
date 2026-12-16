// ============================================================================
// Mindive — Adaptive Recovery & Feedback Routes
// Owner: B · Mount oleh A di routes/index.js: /api/recovery
// Endpoints:
//   GET   /recommendations
//   GET   /plans
//   POST  /plans
//   PATCH /plans/:id
//   POST  /plans/:id/feedback
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import {
  assertUuid,
  asyncHandler,
  parseOrThrow,
  requireUserId,
} from "../lib/http.js";
import { recommendationService } from "../services/recommendation.service.js";
import { recoveryService } from "../services/recovery.service.js";
import {
  CONDITION_CHANGES,
  PLAN_STATUSES,
  RECOMMENDATION_TYPES,
} from "../types/enums.js";

const recQuerySchema = z.object({
  insight_id: z.string().uuid().optional(),
});

const listPlansSchema = z.object({
  status: z.enum(PLAN_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const createPlanSchema = z.object({
  insight_id: z.string().uuid().optional(),
  recommendation_type: z.enum(RECOMMENDATION_TYPES),
});

const updatePlanSchema = z.object({
  status: z.enum(["selected", "in_progress", "completed", "skipped"]),
});

const feedbackSchema = z.object({
  helpful: z.boolean(),
  condition_change: z.enum(CONDITION_CHANGES),
  effort_level: z.number().int().min(1).max(3).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
});

export const recoveryRouter = Router();

recoveryRouter.get(
  "/recommendations",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(recQuerySchema, req.query);
    const result = await recommendationService.getRecommendationsForUser(
      userId,
      { insightId: query.insight_id ?? null }
    );
    res.json(result);
  })
);

recoveryRouter.get(
  "/plans",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(listPlansSchema, req.query);
    const result = await recoveryService.listPlans(userId, query);
    res.json(result);
  })
);

recoveryRouter.post(
  "/plans",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(createPlanSchema, req.body);
    const result = await recoveryService.createPlan(userId, body);
    res.status(201).json(result);
  })
);

recoveryRouter.patch(
  "/plans/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const body = parseOrThrow(updatePlanSchema, req.body);
    const result = await recoveryService.updatePlanStatus(
      userId,
      id,
      body.status
    );
    res.json(result);
  })
);

recoveryRouter.post(
  "/plans/:id/feedback",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const body = parseOrThrow(feedbackSchema, req.body);
    const result = await recoveryService.submitFeedback(userId, id, body);
    res.status(201).json(result);
  })
);
