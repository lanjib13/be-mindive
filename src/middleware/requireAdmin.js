import { errors } from "../lib/errors.js";

export function requireAdmin(req, _res, next) {
  if (req.auth?.role !== "admin") return next(errors.forbidden());
  next();
}
