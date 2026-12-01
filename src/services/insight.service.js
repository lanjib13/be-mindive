// ============================================================================
// Mindive — Wellbeing Insight Service
// Owner: B · Rujukan: PRD FR-5 · openapi.yml (/analysis/run, /insights, /insights/:id)
// ============================================================================

import { runAnalysis } from "../engine/index.js";
import { HttpError } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { toDateString } from "../lib/serialize.js";
import { MINDIVE_DISCLAIMER } from "../types/domain.js";
import { recommendationService } from "./recommendation.service.js";

export function formatInsightSummary(row) {
  const payload = row.enginePayload ?? {};
  return {
    id: row.id,
    insight_type: row.insightType,
    severity: row.severity,
    ai_status: row.aiStatus,
    sample_size: row.sampleSize,
    period: {
      start: toDateString(row.periodStart),
      end: toDateString(row.periodEnd),
    },
    summary:
      typeof payload.summary === "string"
        ? payload.summary
        : row.aiExplanation ?? "",
  };
}

export const insightService = {
  /**
   * POST /api/analysis/run — Pemicu manual engine analisis (mengembalikan AnalysisResult).
   */
  async triggerAnalysis(userId, { force = false } = {}) {
    const res = await runAnalysis({ userId, force });
    const aiFallbackCount = res.insights.filter(
      (i) => i.aiStatus === "fallback"
    ).length;

    return {
      status: "completed",
      insights_created: res.insights.length,
      warnings_created: res.warnings.length,
      baseline_status: res.baselineStatus,
      sample_size: res.sampleSize,
      ai_fallback_count: aiFallbackCount,
    };
  },

  /**
   * GET /api/insights — Daftar insight terpaginasi milik userId.
   */
  async listInsights(userId, { type, page = 1, limit = 20 }) {
    const where = {
      userId,
      ...(type ? { insightType: type } : {}),
    };
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      prisma.wellbeingInsight.findMany({
        where,
        orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.wellbeingInsight.count({ where }),
    ]);

    return {
      items: rows.map(formatInsightSummary),
      page,
      limit,
      total,
    };
  },

  /**
   * GET /api/insights/:id — Detail insight + evidence + disclaimer + 3 rekomendasi terpersonalisasi.
   */
  async getInsightById(userId, id) {
    const row = await prisma.wellbeingInsight.findFirst({
      where: { id, userId },
    });
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Insight tidak ditemukan.");
    }

    const recs = await recommendationService.getRecommendationsForUser(userId, {
      insightId: row.id,
      triggerKey: row.insightType,
      excludeRecent24h: false,
    });

    const payload = row.enginePayload ?? {};
    const evidence =
      payload.evidence && typeof payload.evidence === "object"
        ? payload.evidence
        : {
            period: payload.period ?? {
              start: toDateString(row.periodStart),
              end: toDateString(row.periodEnd),
            },
            sample_size: row.sampleSize,
            metrics: payload.metrics ?? [],
          };

    return {
      ...formatInsightSummary(row),
      explanation: row.aiExplanation ?? "",
      evidence,
      disclaimer: MINDIVE_DISCLAIMER,
      recommendations: recs.items,
    };
  },
};
