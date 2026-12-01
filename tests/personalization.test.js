import { describe, expect, it } from "vitest";
import {
  aggregateFeedbackByType,
  rankRecommendations,
  scoreRecommendation,
  selectRecommendations,
} from "../src/engine/personalization.js";
import { RECOMMENDATION_CATALOG } from "../src/types/domain.js";

describe("engine/personalization — PRD §9.6 & AC-8.3", () => {
  it("memuat seluruh 10 jenis rekomendasi sesuai PRD Lampiran C", () => {
    expect(Object.keys(RECOMMENDATION_CATALOG)).toHaveLength(10);
    expect(RECOMMENDATION_CATALOG.breathing_478.baseScore).toBe(0.9);
    expect(RECOMMENDATION_CATALOG.sleep_hygiene.baseScore).toBe(0.92);
    expect(RECOMMENDATION_CATALOG.task_triage.baseScore).toBe(0.88);
  });

  it("menghitung contoh PRD §9.6 tepat (breathing_478: 3 helpful, 1 not_helpful => adj 0.333, eff 1.05)", () => {
    const scored = scoreRecommendation("breathing_478", {
      total: 4,
      helpfulCount: 3,
      notHelpfulCount: 1,
      worseCount: 0,
      recentConsecutiveHelpful: 1,
      lastCompletedAt: null,
    });

    expect(scored.adjustment).toBe(0.333);
    expect(scored.effectiveScore).toBe(1.05);
    expect(scored.demoted).toBe(false);
  });

  it("menjaga adjustment = 0 saat total feedback < 2 (§9.6)", () => {
    const scored = scoreRecommendation("breathing_478", {
      total: 1,
      helpfulCount: 0,
      notHelpfulCount: 1,
      worseCount: 0,
      recentConsecutiveHelpful: 0,
      lastCompletedAt: null,
    });
    expect(scored.adjustment).toBe(0);
    expect(scored.effectiveScore).toBe(0.9);
    expect(scored.demoted).toBe(false);
  });

  it("menurunkan prioritas rekomendasi setelah >= 2 feedback negatif dan mengubah urutan (AC-8.3)", () => {
    const candidates = ["breathing_478", "micro_break", "light_walk"];

    // Sebelum feedback: breathing_478 (0.90) #1
    const before = rankRecommendations(candidates, new Map());
    expect(before[0].recommendationType).toBe("breathing_478");

    // Setelah 2 feedback negatif + 1 worse pada breathing_478
    const feedbackRows = [
      {
        helpful: false,
        conditionChange: "same",
        createdAt: "2026-12-06T08:00:00Z",
        plan: { recommendationType: "breathing_478", completedAt: null },
      },
      {
        helpful: false,
        conditionChange: "worse",
        createdAt: "2026-12-07T08:00:00Z",
        plan: { recommendationType: "breathing_478", completedAt: null },
      },
    ];
    const feedbackMap = aggregateFeedbackByType(feedbackRows);
    const after = rankRecommendations(candidates, feedbackMap);

    // breathing_478 harus ter-demote ke posisi paling bawah
    expect(after[after.length - 1].recommendationType).toBe("breathing_478");
    expect(after[after.length - 1].demoted).toBe(true);
    expect(after[0].recommendationType).toBe("micro_break");
  });

  it("memulihkan status demoted setelah 2 feedback positif beruntun (§9.6)", () => {
    const scored = scoreRecommendation("breathing_478", {
      total: 4,
      helpfulCount: 2,
      notHelpfulCount: 2,
      worseCount: 1, // adjustment = -0.5, tapi 2 feedback positif terbaru memulihkan demotion
      recentConsecutiveHelpful: 2,
      lastCompletedAt: null,
    });

    expect(scored.adjustment).toBe(-0.5);
    expect(scored.demoted).toBe(false);
  });

  it("memilih maksimal 3 rekomendasi dan menghindari duplikat dalam 24 jam (Lampiran C)", () => {
    const result = selectRecommendations({
      triggerKey: "rest_deficit_pattern",
      feedbackByType: new Map(),
      recentlyOfferedTypes: new Set(["sleep_hygiene"]),
      limit: 3,
    });

    expect(result.items).toHaveLength(3);
    expect(
      result.items.some((r) => r.recommendationType === "sleep_hygiene")
    ).toBe(false);
  });
});
