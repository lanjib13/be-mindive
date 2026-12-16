import { Router } from "express";
import { authService } from "../services/auth.service.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { RATE_LIMITS } from "../config/constants.js";

export const authRouter = Router();

authRouter.post("/register", (req, res, next) =>
  authService.register(req.body).then((body) => res.status(201).json(body)).catch(next),
);
authRouter.post("/login", rateLimit({ ...RATE_LIMITS.login, keyPrefix: "login" }), (req, res, next) =>
  authService.login(req.body).then((body) => res.status(200).json(body)).catch(next),
);
authRouter.post("/refresh", (req, res, next) =>
  authService.refresh(req.body.refresh_token).then((body) => res.status(200).json(body)).catch(next),
);
authRouter.post("/logout", requireAuth, (req, res, next) => {
  const header = req.headers.authorization || "";
  const accessToken = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  authService.logout(req.auth, req.body?.refresh_token, accessToken).then(() => res.status(204).end()).catch(next);
});
authRouter.get("/session", requireAuth, (req, res, next) =>
  authService.session(req.auth).then((body) => res.status(200).json(body)).catch(next),
);
authRouter.post("/forgot-password", (req, res, next) =>
  authService.forgotPassword(req.body).then(() =>
    res.status(202).json({ message: "Jika email tersebut terdaftar, tautan pemulihan telah dikirim." }),
  ).catch(next),
);
authRouter.post("/reset-password", (req, res, next) =>
  authService.resetPassword(req.body).then(() =>
    res.status(200).json({ message: "Password berhasil diperbarui. Silakan masuk kembali." }),
  ).catch(next),
);
