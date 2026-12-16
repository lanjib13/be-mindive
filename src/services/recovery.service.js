// ============================================================================
// Mindive — Recovery Plan & Feedback Service
// Owner: B · Rujukan: PRD FR-8 · openapi.yml (/recovery/plans, /recovery/plans/:id/feedback)
// ============================================================================

import {
  aggregateFeedbackByType,
  scoreRecommendation,
} from "../engine/personalization.js";
import { HttpError } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { toRequiredNumber } from "../lib/serialize.js";
import { RECOMMENDATION_CATALOG } from "../types/domain.js";

const PLAN_EXPIRY_HOURS = 72;

export function formatRecoveryPlan(row) {
  return {
    id: row.id,
    insight_id: row.insightId,
    recommendation_type: row.recommendationType,
    title: row.title,
    description: row.description,
    base_score: toRequiredNumber(row.baseScore, "base_score"),
    effective_score: toRequiredNumber(row.effectiveScore, "effective_score"),
    status: row.status,
    selected_at: row.selectedAt ? row.selectedAt.toISOString() : null,
    completed_at: row.completedAt ? row.completedAt.toISOString() : null,
    expires_at: row.expiresAt ? row.expiresAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
    feedback_count: Array.isArray(row.feedback) ? row.feedback.length : 0,
    feedback: Array.isArray(row.feedback) ? row.feedback.map(formatFeedback) : [],
  };
}

function formatFeedback(row) {
  return {
    id: row.id,
    recovery_plan_id: row.recoveryPlanId,
    helpful: row.helpful,
    condition_change: row.conditionChange,
    effort_level: row.effortLevel,
    note: row.note,
    created_at: row.createdAt.toISOString(),
  };
}

/**
 * Tandai otomatis plan yang sudah melewati `expires_at` menjadi `expired` (PRD FR-8).
 */
async function expireStalePlans(userId) {
  await prisma.recoveryPlan.updateMany({
    where: {
      userId,
      status: { in: ["suggested", "selected", "in_progress"] },
      expiresAt: { lt: new Date() },
    },
    data: { status: "expired" },
  });
}

export const recoveryService = {
  /**
   * GET /api/recovery/plans — Riwayat recovery plan milik userId (auto-expire dulu).
   */
  async listPlans(userId, { status, page = 1, limit = 20 }) {
    await expireStalePlans(userId);

    const where = {
      userId,
      ...(status ? { status } : {}),
    };
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      prisma.recoveryPlan.findMany({
        where,
        include: { feedback: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.recoveryPlan.count({ where }),
    ]);

    return {
      items: rows.map(formatRecoveryPlan),
      page,
      limit,
      total,
    };
  },

  /**
   * POST /api/recovery/plans — Pilih rekomendasi dari insight -> buat plan berstatus `selected` (+72 jam expires_at).
   */
  async createPlan(userId, { insight_id, recommendation_type }) {
    await expireStalePlans(userId);

    const insight = insight_id
      ? await prisma.wellbeingInsight.findFirst({
          where: { id: insight_id, userId },
          select: { id: true },
        })
      : await prisma.wellbeingInsight.findFirst({
          where: { userId },
          orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
          select: { id: true },
        });
    if (!insight) {
      throw new HttpError(
        insight_id ? 404 : 400,
        insight_id ? "NOT_FOUND" : "INSIGHT_REQUIRED",
        insight_id
          ? "Insight tidak ditemukan."
          : "Jalankan analisis pola terlebih dahulu sebelum membuat rencana pemulihan."
      );
    }

    const catalogItem = RECOMMENDATION_CATALOG[recommendation_type];
    if (!catalogItem) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Jenis rekomendasi tidak dikenali."
      );
    }

    const existingActive = await prisma.recoveryPlan.findFirst({
      where: {
        userId,
        recommendationType: catalogItem.recommendationType,
        status: { in: ["selected", "in_progress"] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      include: { feedback: { orderBy: { createdAt: "desc" } } },
      orderBy: { createdAt: "desc" },
    });
    if (existingActive) {
      return formatRecoveryPlan(existingActive);
    }

    const feedbackRows = await prisma.recoveryFeedback.findMany({
      where: { userId },
      include: {
        plan: { select: { recommendationType: true, completedAt: true } },
      },
    });

    const feedbackByType = aggregateFeedbackByType(feedbackRows);
    const scored = scoreRecommendation(
      recommendation_type,
      feedbackByType.get(recommendation_type)
    );

    const now = new Date();
    const expiresAt = new Date(now.getTime() + PLAN_EXPIRY_HOURS * 60 * 60 * 1000);

    const created = await prisma.recoveryPlan.create({
      data: {
        userId,
        insightId: insight.id,
        recommendationType: catalogItem.recommendationType,
        title: catalogItem.title,
        description: catalogItem.description,
        baseScore: scored.baseScore,
        effectiveScore: scored.effectiveScore,
        status: "selected",
        selectedAt: now,
        expiresAt,
      },
      include: { feedback: { orderBy: { createdAt: "desc" } } },
    });

    return formatRecoveryPlan(created);
  },

  /**
   * PATCH /api/recovery/plans/:id — Perbarui status plan (selected -> in_progress -> completed/skipped).
   */
  async updatePlanStatus(userId, id, status) {
    await expireStalePlans(userId);

    const existing = await prisma.recoveryPlan.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Rencana pemulihan tidak ditemukan.");
    }
    if (existing.status === "expired") {
      throw new HttpError(
        409,
        "PLAN_EXPIRED",
        "Rencana pemulihan ini sudah kedaluwarsa dan tidak dapat diubah."
      );
    }

    const now = new Date();
    const updated = await prisma.recoveryPlan.update({
      where: { id: existing.id },
      data: {
        status,
        ...(status === "selected" && !existing.selectedAt
          ? { selectedAt: now }
          : {}),
        ...(status === "completed" ? { completedAt: now } : {}),
      },
    });

    return formatRecoveryPlan(updated);
  },

  /**
   * POST /api/recovery/plans/:id/feedback — Kirim evaluasi & hitung ulang skor personalisasi (§9.6, AC-8.1..AC-8.5).
   */
  async submitFeedback(userId, planId, input) {
    await expireStalePlans(userId);

    const plan = await prisma.recoveryPlan.findFirst({
      where: { id: planId, userId },
    });
    if (!plan) {
      throw new HttpError(404, "NOT_FOUND", "Rencana pemulihan tidak ditemukan.");
    }

    // AC-8.5: Plan kedaluwarsa ditolak 409 PLAN_EXPIRED (kecuali plan yang sudah completed)
    const isExpiredByTime =
      plan.status !== "completed" &&
      Boolean(plan.expiresAt && plan.expiresAt < new Date());
    if (plan.status === "expired" || isExpiredByTime) {
      if (plan.status !== "expired") {
        await prisma.recoveryPlan.update({
          where: { id: plan.id },
          data: { status: "expired" },
        });
      }
      throw new HttpError(
        409,
        "PLAN_EXPIRED",
        "Rencana pemulihan telah kedaluwarsa sehingga tidak dapat menerima evaluasi baru."
      );
    }

    // PRD FR-8: Feedback hanya boleh untuk plan berstatus in_progress atau completed
    if (plan.status !== "in_progress" && plan.status !== "completed") {
      throw new HttpError(
        409,
        "INVALID_PLAN_STATUS",
        "Evaluasi hanya dapat dikirim untuk rencana yang sedang dijalankan (in_progress) atau selesai (completed)."
      );
    }

    const created = await prisma.recoveryFeedback.create({
      data: {
        userId,
        recoveryPlanId: plan.id,
        helpful: input.helpful,
        conditionChange: input.condition_change,
        effortLevel: input.effort_level ?? null,
        note: input.note ?? null,
      },
    });

    // Hitung ulang skor personalisasi setelah feedback tersimpan (§9.6)
    const allFeedback = await prisma.recoveryFeedback.findMany({
      where: { userId },
      include: {
        plan: { select: { recommendationType: true, completedAt: true } },
      },
    });
    const feedbackByType = aggregateFeedbackByType(allFeedback);
    const updatedScore = scoreRecommendation(
      plan.recommendationType,
      feedbackByType.get(plan.recommendationType)
    );

    return {
      feedback: formatFeedback(created),
      personalization: {
        recommendation_type: plan.recommendationType,
        adjustment: updatedScore.adjustment,
        effective_score: updatedScore.effectiveScore,
      },
    };
  },
};
