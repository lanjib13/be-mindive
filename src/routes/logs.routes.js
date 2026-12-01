// ============================================================================
// Mindora — Activity & Lifestyle Log Routes
// Owner: B · Target: D2 (2 Des 2026)
// Mount oleh A di routes/index.ts:
//   - /api/activities -> activitiesRouter (GET /, POST /, DELETE /:id)
//   - /api/lifestyle  -> lifestyleRouter  (GET /, POST /, PATCH /:id)
// ============================================================================

import { Router } from "express";

export const activitiesRouter = Router();
export const lifestyleRouter = Router();

// TODO (D2): Pasang requireAuth + zod validation + handler log
