// ============================================================================
// Mindive — Analysis & Insight Routes
// Owner: B · Target: D4 (4 Des 2026)
// Mount oleh A di routes/index.ts:
//   - /api/analysis -> analysisRouter (POST /run)
//   - /api/insights -> insightRouter  (GET /, GET /:id)
// ============================================================================

import { Router } from "express";

export const analysisRouter = Router();
export const insightRouter = Router();

// TODO (D4): Pasang requireAuth + rateLimit (10/jam/user untuk /run) + handler
