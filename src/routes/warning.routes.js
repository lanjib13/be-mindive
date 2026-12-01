// ============================================================================
// Mindive — Early Warning Routes
// Owner: B · Mount oleh A di routes/index.js: /api/warnings
// Endpoints: GET /, PATCH /:id
// ============================================================================

import { Router } from "express";
import { z } from "zod";
import {
  assertUuid,
  asyncHandler,
  parseOrThrow,
  requireUserId,
} from "../lib/http.js";
import { warningService } from "../services/warning.service.js";
import { WARNING_STATUSES } from "../types/enums.js";

const listQuerySchema = z.object({
  status: z.enum(WARNING_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const updateWarningSchema = z.object({
  status: z.enum(["acknowledged", "resolved"]),
});

export const warningRouter = Router();

warningRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const query = parseOrThrow(listQuerySchema, req.query);
    const result = await warningService.listWarnings(userId, query);
    res.json(result);
  })
);

warningRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req);
    const id = assertUuid(req.params.id);
    const body = parseOrThrow(updateWarningSchema, req.body);
    const result = await warningService.updateWarningStatus(
      userId,
      id,
      body.status
    );
    res.json(result);
  })
);
