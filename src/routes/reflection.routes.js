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

const weekStartParamSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format weekStart harus YYYY-MM-DD.");

const saveNotesSchema = z.object({
  notes: z
    .record(z.string().max(16), z.string().max(500))
    .refine(
      (obj) => Object.keys(obj).length <= 10,
      "Maksimal 10 catatan refleksi."
    ),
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

reflectionRouter.patch(
  "/weekly/:weekStart/notes",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const weekStart = parseOrThrow(weekStartParamSchema, req.params.weekStart);
    const body = parseOrThrow(saveNotesSchema, req.body ?? {});
    const result = await reflectionService.saveReflectionNotes(
      userId,
      weekStart,
      body.notes
    );
    res.json(result);
  })
);
