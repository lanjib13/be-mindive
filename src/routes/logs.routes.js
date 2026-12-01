// ============================================================================
// Mindive — Activity & Lifestyle Log Routes
// Owner: B · Mount oleh A di routes/index.js:
//   - /api/activities -> activitiesRouter (GET /, POST /, DELETE /:id)
//   - /api/lifestyle  -> lifestyleRouter  (GET /, POST /, PATCH /:id)
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import {
  assertUuid,
  asyncHandler,
  parseOrThrow,
  requireUserId,
} from "../lib/http.js";
import { checkinService } from "../services/checkin.service.js";
import { ACTIVITY_CATEGORIES } from "../types/enums.js";

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.");

const rangeQuerySchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

const activityCreateSchema = z.object({
  activity_date: isoDateSchema,
  category: z.enum(ACTIVITY_CATEGORIES),
  intensity: z.number().int().min(1).max(3),
  duration_minutes: z.number().int().min(1).max(720).nullable().optional(),
});

const halfStepSleepSchema = z
  .number()
  .min(0)
  .max(12)
  .refine((v) => Math.round(v * 2) === v * 2, {
    message: "sleep_hours harus kelipatan 0.5 jam.",
  });

const lifestyleCreateSchema = z.object({
  log_date: isoDateSchema,
  sleep_hours: halfStepSleepSchema,
  sleep_quality: z.number().int().min(1).max(5).nullable().optional(),
  screen_before_bed_minutes: z
    .number()
    .int()
    .min(0)
    .max(600)
    .nullable()
    .optional(),
  caffeine_cups: z.number().int().min(0).max(10).nullable().optional(),
});

const lifestyleUpdateSchema = z
  .object({
    sleep_hours: halfStepSleepSchema.optional(),
    sleep_quality: z.number().int().min(1).max(5).nullable().optional(),
    screen_before_bed_minutes: z
      .number()
      .int()
      .min(0)
      .max(600)
      .nullable()
      .optional(),
    caffeine_cups: z.number().int().min(0).max(10).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Minimal satu field harus diisi untuk pembaruan.",
  });

export const activitiesRouter = Router();
export const lifestyleRouter = Router();

activitiesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(rangeQuerySchema, req.query);
    const result = await checkinService.listActivities(userId, query);
    res.json(result);
  })
);

activitiesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(activityCreateSchema, req.body);
    const result = await checkinService.createActivity(userId, body);
    res.status(201).json(result);
  })
);

activitiesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    await checkinService.deleteActivity(userId, id);
    res.status(204).send();
  })
);

lifestyleRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(rangeQuerySchema, req.query);
    const result = await checkinService.listLifestyle(userId, query);
    res.json(result);
  })
);

lifestyleRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(lifestyleCreateSchema, req.body);
    const result = await checkinService.createOrUpdateLifestyle(userId, body);
    res.status(201).json(result);
  })
);

lifestyleRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const body = parseOrThrow(lifestyleUpdateSchema, req.body);
    const result = await checkinService.updateLifestyle(userId, id, body);
    res.json(result);
  })
);
