// ============================================================================
// Mindive — Check-in Routes
// Owner: B · Mount oleh A di routes/index.ts: /api/checkins
// Endpoints: POST /, GET /, GET /:id, PATCH /:id, DELETE /:id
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

const halfStepSleepSchema = z
  .number()
  .min(0)
  .max(12)
  .refine((v) => Math.round(v * 2) === v * 2, {
    message: "sleep_hours harus kelipatan 0.5 jam.",
  });

const checkinCreateSchema = z.object({
  checkin_date: isoDateSchema,
  mood_score: z.number().int().min(1).max(5),
  energy_score: z.number().int().min(1).max(5),
  stress_score: z.number().int().min(1).max(5),
  note: z.string().max(500).nullable().optional(),
  activities: z
    .array(
      z.object({
        category: z.enum(ACTIVITY_CATEGORIES),
        intensity: z.number().int().min(1).max(3),
        duration_minutes: z.number().int().min(1).max(720).nullable().optional(),
      })
    )
    .min(1)
    .max(10),
  lifestyle: z.object({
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
  }),
});

const checkinUpdateSchema = z
  .object({
    mood_score: z.number().int().min(1).max(5).optional(),
    energy_score: z.number().int().min(1).max(5).optional(),
    stress_score: z.number().int().min(1).max(5).optional(),
    note: z.string().max(500).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Minimal satu field harus diisi untuk pembaruan.",
  });

const listQuerySchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const checkinRouter = Router();

checkinRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const body = parseOrThrow(checkinCreateSchema, req.body);
    const result = await checkinService.createOrUpdateCheckin(userId, body);
    res.status(201).json(result);
  })
);

checkinRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(listQuerySchema, req.query);
    const result = await checkinService.listCheckins(userId, query);
    res.json(result);
  })
);

checkinRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const result = await checkinService.getCheckinById(userId, id);
    res.json(result);
  })
);

checkinRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const body = parseOrThrow(checkinUpdateSchema, req.body);
    const result = await checkinService.updateCheckin(userId, id, body);
    res.json(result);
  })
);

checkinRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    await checkinService.deleteCheckin(userId, id);
    res.status(204).send();
  })
);
