import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { companionService } from "../services/companion.service.js";
import { RATE_LIMITS } from "../config/constants.js";

export const aiRouter = Router();

aiRouter.use(requireAuth);
aiRouter.post("/companion", rateLimit({ ...RATE_LIMITS.ai, keyPrefix: "ai" }), (req, res, next) =>
  companionService.ask(req.auth, req.body).then((body) => res.status(200).json(body)).catch(next),
);
aiRouter.get("/conversations", (req, res, next) =>
  companionService.list(req.auth, req.query.thread_id).then((body) => res.status(200).json(body)).catch(next),
);
aiRouter.delete("/conversations/:threadId", (req, res, next) =>
  companionService.delete(req.auth, req.params.threadId).then(() => res.status(204).end()).catch(next),
);
