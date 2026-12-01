import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
import { adminService } from "../services/admin.service.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/overview", (req, res, next) =>
  adminService.overview().then((body) => res.status(200).json(body)).catch(next),
);
adminRouter.get("/users", (req, res, next) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  adminService.users({
    search: req.query.search,
    role: req.query.role,
    page,
    limit,
  }).then((body) => res.status(200).json(body)).catch(next);
});
adminRouter.patch("/users/:id/role", (req, res, next) =>
  adminService.updateRole(req.auth, req.params.id, req.body).then((body) => res.status(200).json(body)).catch(next),
);
adminRouter.get("/contents", (req, res, next) => {
  const published = req.query.published === undefined
    ? undefined
    : req.query.published === "true";
  adminService.listContents(published).then((body) => res.status(200).json(body)).catch(next);
});
adminRouter.post("/contents", (req, res, next) =>
  adminService.createContent(req.auth, req.body).then((body) => res.status(201).json(body)).catch(next),
);
adminRouter.patch("/contents/:id", (req, res, next) =>
  adminService.updateContent(req.auth, req.params.id, req.body).then((body) => res.status(200).json(body)).catch(next),
);
adminRouter.delete("/contents/:id", (req, res, next) =>
  adminService.deleteContent(req.auth, req.params.id).then(() => res.status(204).end()).catch(next),
);
adminRouter.get("/reports", (req, res, next) => {
  if (req.query.format && req.query.format !== "json" && req.query.format !== "csv") {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Format laporan tidak valid.", details: {} },
    });
  }
  adminService.report(req.query.from || "1970-01-01", req.query.to || new Date().toISOString().slice(0, 10))
    .then((body) => {
      if (req.query.format === "csv") {
        res.set("Content-Type", "text/csv");
        const header = "day,checkins,avg_mood,avg_energy,avg_stress,avg_sleep\n";
        const csv = body.rows.map((row) =>
          [row.day, row.checkins, row.avg_mood, row.avg_energy, row.avg_stress, row.avg_sleep ?? ""].join(","),
        ).join("\n");
        return res.status(200).send(header + csv);
      }
      return res.status(200).json(body);
    }).catch(next);
});
adminRouter.get("/system", (req, res, next) =>
  adminService.system().then((body) => res.status(200).json(body)).catch(next),
);
