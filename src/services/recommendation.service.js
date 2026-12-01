// ============================================================================
// Mindive — Recommendation Service
// Owner: B · Rujukan: PRD FR-8, §9.6, Lampiran C · openapi.yml (/recovery/recommendations)
// ============================================================================

import {
  aggregateFeedbackByType,
  selectRecommendations,
} from "../engine/personalization.js";
import { prisma } from "../lib/prisma.js";

export function formatRecommendation(item) {
  return {
    recommendation_type: item.recommendationType,
    title: item.title,
    description: item.description,
    duration_minutes: item.durationMinutes,
    base_score: item.baseScore,
    effective_score: item.effectiveScore,
    reason: item.reason,
    demoted: item.demoted,
  };
}

export const recommendationService = {
  /**
   * Ambil maks 3 rekomendasi terurut berdasarkan skor personalisasi §9.6.
   * Mendukung filter triggerKey (dari insight_type / warning metric) dan pencegahan duplikat 24 jam.
   */
  async getRecommendationsForUser(
    userId,
    { insightId = null, triggerKey = null, excludeRecent24h = true } = {}
  ) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [feedbackRows, recentPlans, targetInsight, activeWarning] =
      await Promise.all([
        prisma.recoveryFeedback.findMany({
          where: { userId },
          include: {
            plan: { select: { recommendationType: true, completedAt: true } },
          },
        }),
        excludeRecent24h
          ? prisma.recoveryPlan.findMany({
              where: {
                userId,
                createdAt: { gte: since24h },
                status: { in: ["suggested", "skipped", "expired"] },
              },
              select: { recommendationType: true },
            })
          : Promise.resolve([]),
        insightId
          ? prisma.wellbeingInsight.findFirst({
              where: { id: insightId, userId },
              select: { insightType: true },
            })
          : prisma.wellbeingInsight.findFirst({
              where: { userId },
              orderBy: { createdAt: "desc" },
              select: { insightType: true },
            }),
        prisma.earlyWarning.findFirst({
          where: { userId, status: { in: ["active", "acknowledged"] } },
          orderBy: { createdAt: "desc" },
          select: { metric: true },
        }),
      ]);

    const resolvedTrigger =
      triggerKey ?? targetInsight?.insightType ?? activeWarning?.metric ?? null;

    const feedbackByType = aggregateFeedbackByType(feedbackRows);
    const recentlyOfferedTypes = new Set(
      recentPlans.map((p) => p.recommendationType)
    );

    const selection = selectRecommendations({
      triggerKey: resolvedTrigger,
      feedbackByType,
      recentlyOfferedTypes,
      limit: 3,
    });

    return {
      items: selection.items.map(formatRecommendation),
      personalization_applied: selection.personalizationApplied,
    };
  },
};
