import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { profileService } from "../services/profile.service.js";
import { validate } from "../lib/validate.js";
import { AVATAR_CHARACTERS } from "../types/enums.js";

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/", (req, res, next) =>
  profileService.getMe(req.auth).then((body) => res.status(200).json(body)).catch(next),
);
meRouter.patch("/profile", (req, res, next) => {
  const schema = z.object({
    display_name: z.string().min(2).max(40).optional(),
    birth_year: z.number().int().min(1900).max(2015).optional(),
    activity_profile: z.enum(["student", "worker", "general", "other"]).optional(),
    active_hours: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/).optional(),
    timezone: z.string().optional(),
    avatar_character: z.enum(AVATAR_CHARACTERS).optional(),
  });
  profileService.updateProfile(req.auth, validate(schema, req.body))
    .then((body) => res.status(200).json(body)).catch(next);
});
meRouter.post("/consent", (req, res, next) => {
  const schema = z.object({
    consent_type: z.enum(["privacy", "ai_data", "analytics"]),
    granted: z.boolean(),
    version: z.string().min(1),
  });
  profileService.recordConsent(req.auth, validate(schema, req.body))
    .then((body) => res.status(201).json(body)).catch(next);
});

export const onboardingRouter = Router();
onboardingRouter.post("/complete", requireAuth, (req, res, next) => {
  const schema = z.object({
    display_name: z.string().min(2).max(40),
    activity_profile: z.enum(["student", "worker", "general", "other"]),
    active_hours: z.string().optional(),
    timezone: z.string().optional(),
    avatar_character: z.enum(AVATAR_CHARACTERS).optional(),
  });
  profileService.completeOnboarding(req.auth, validate(schema, req.body))
    .then((body) => res.status(200).json(body)).catch(next);
});
