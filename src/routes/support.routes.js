import { Router } from "express";
import { supportService } from "../services/support.service.js";

export const supportRouter = Router();

supportRouter.get("/contents", (req, res, next) =>
  supportService.list(req.query.category).then((body) => res.status(200).json(body)).catch(next),
);
supportRouter.get("/contents/:slug", (req, res, next) =>
  supportService.getBySlug(req.params.slug).then((body) => res.status(200).json(body)).catch(next),
);
