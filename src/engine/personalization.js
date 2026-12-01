// ============================================================================
// Mindive — Adaptive Recovery Personalization Engine (§9.6 & Lampiran C)
// Owner: B · Rujukan: PRD-Mindive.md §9.6, FR-8 (AC-8.1..AC-8.5), Lampiran C
// ============================================================================

import { roundTo } from "../lib/stats.js";
import { RECOMMENDATION_CATALOG } from "../types/domain.js";
import { RECOMMENDATION_TYPES } from "../types/enums.js";

/**
 * Pemetaan pemicu insight/warning ke kandidat rekomendasi utama (Lampiran C).
 */
const TRIGGER_CANDIDATES = {
  stress_sleep_link: ["breathing_478", "sleep_hygiene", "wind_down_routine", "screen_curfew"],
  rest_deficit_pattern: ["sleep_hygiene", "screen_curfew", "wind_down_routine", "micro_break"],
  activity_load_pattern: ["micro_break", "task_triage", "hydration_meal", "breathing_478"],
  mood_energy_link: ["light_walk", "journaling_5min", "social_connect", "hydration_meal"],
  recovery_trend: ["light_walk", "micro_break", "journaling_5min", "sleep_hygiene"],
  stress: ["breathing_478", "task_triage", "micro_break"],
  energy: ["light_walk", "micro_break", "hydration_meal", "sleep_hygiene"],
  mood: ["journaling_5min", "social_connect", "light_walk"],
  sleep_hours: ["sleep_hygiene", "screen_curfew", "wind_down_routine"],
};

const TRIGGER_REASON_ID = {
  breathing_478: "Cocok dicoba saat catatan stres sedang meningkat.",
  micro_break: "Membantu memberi jeda di sela aktivitas berintensitas tinggi.",
  sleep_hygiene: "Mendukung ritme istirahat saat durasi tidur tercatat lebih singkat.",
  journaling_5min: "Membantu mengurai pikiran saat mood tercatat menurun.",
  light_walk: "Langkah ringan untuk menyegarkan energi secara bertahap.",
  screen_curfew: "Mendukung persiapan tidur dengan mengurangi paparan layar malam hari.",
  task_triage: "Membantu memecah beban kerja atau belajar menjadi langkah kecil.",
  social_connect: "Berbincang ringan dengan orang terdekat dapat memberi ruang dukungan.",
  hydration_meal: "Menjaga asupan dasar saat aktivitas berlangsung panjang.",
  wind_down_routine: "Membantu transisi tubuh menuju tidur yang lebih tenang.",
};

/**
 * Agregasi baris recovery_feedback per recommendation_type.
 * @param {Array<{
 *   helpful: boolean,
 *   conditionChange: 'better' | 'same' | 'worse',
 *   createdAt: Date | string,
 *   plan: { recommendationType: string, completedAt?: Date | string | null }
 * }>} feedbackRows
 * @returns {Map<string, {
 *   recommendationType: string,
 *   total: number,
 *   helpfulCount: number,
 *   notHelpfulCount: number,
 *   worseCount: number,
 *   recentConsecutiveHelpful: number,
 *   lastCompletedAt: Date | null
 * }>}
 */
export function aggregateFeedbackByType(feedbackRows) {
  const grouped = new Map();

  for (const row of feedbackRows ?? []) {
    const recType = row.plan?.recommendationType ?? row.recommendationType;
    if (!recType) continue;
    if (!grouped.has(recType)) grouped.set(recType, []);
    grouped.get(recType).push(row);
  }

  const result = new Map();
  for (const [recType, rows] of grouped.entries()) {
    // Urutkan terbaru terlebih dahulu untuk menghitung feedback positif beruntun terbaru
    const sortedDesc = [...rows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    let helpfulCount = 0;
    let notHelpfulCount = 0;
    let worseCount = 0;
    let lastCompletedAt = null;

    for (const r of sortedDesc) {
      if (r.helpful) helpfulCount += 1;
      else notHelpfulCount += 1;
      if (r.conditionChange === "worse") worseCount += 1;

      const completed = r.plan?.completedAt ? new Date(r.plan.completedAt) : null;
      if (completed && (!lastCompletedAt || completed > lastCompletedAt)) {
        lastCompletedAt = completed;
      }
    }

    let recentConsecutiveHelpful = 0;
    for (const r of sortedDesc) {
      if (r.helpful && r.conditionChange !== "worse") {
        recentConsecutiveHelpful += 1;
      } else {
        break;
      }
    }

    result.set(recType, {
      recommendationType: recType,
      total: sortedDesc.length,
      helpfulCount,
      notHelpfulCount,
      worseCount,
      recentConsecutiveHelpful,
      lastCompletedAt,
    });
  }

  return result;
}

/**
 * Hitung adjustment & effective_score untuk satu jenis rekomendasi sesuai PRD §9.6:
 * - total < 2 => adjustment = 0
 * - adjustment = (helpful - not_helpful) / (total + 2)  (Laplace smoothing)
 * - condition_change === 'worse' => penalti -0.5 tambahan
 * - effective = base_score * (1 + 0.5 * adjustment)
 * - adjustment <= -0.5 => demoted (butuh 2 feedback positif beruntun untuk pulih)
 *
 * @param {string} recommendationType
 * @param {Object | undefined} stats
 */
export function scoreRecommendation(recommendationType, stats) {
  const item = RECOMMENDATION_CATALOG[recommendationType];
  if (!item) {
    throw new Error(`Unknown recommendation_type: ${recommendationType}`);
  }

  const total = stats?.total ?? 0;
  const helpful = stats?.helpfulCount ?? 0;
  const notHelpful = stats?.notHelpfulCount ?? 0;
  const worseCount = stats?.worseCount ?? 0;
  const recentConsecutiveHelpful = stats?.recentConsecutiveHelpful ?? 0;

  let adjustment = 0;
  if (total >= 2) {
    const laplace = (helpful - notHelpful) / (total + 2);
    const worsePenalty = worseCount > 0 ? 0.5 * worseCount : 0;
    adjustment = Math.max(-1, Math.min(1, laplace - worsePenalty));
  }

  const demoted = adjustment <= -0.5 && recentConsecutiveHelpful < 2;
  const rawEffective = item.baseScore * (1 + 0.5 * adjustment);
  const effectiveScore = roundTo(Math.max(0, Math.min(2, rawEffective)), 3);

  return {
    recommendationType: item.recommendationType,
    title: item.title,
    description: item.description,
    durationMinutes: item.durationMinutes,
    baseScore: item.baseScore,
    adjustment: roundTo(adjustment, 3),
    effectiveScore,
    demoted,
    reason: demoted
      ? "Kurang cocok untuk Anda berdasarkan evaluasi sebelumnya."
      : TRIGGER_REASON_ID[item.recommendationType] ?? item.description,
    lastCompletedAt: stats?.lastCompletedAt ?? null,
  };
}

/**
 * Urutkan kandidat rekomendasi berdasarkan skor personalisasi (§9.6):
 * 1. Non-demoted selalu di atas demoted
 * 2. effectiveScore tertinggi lebih dulu
 * 3. Tie-breaker: lastCompletedAt paling lama (null / belum pernah dicoba lebih dulu)
 *
 * @param {string[]} candidates
 * @param {Map<string, Object>} [feedbackByType]
 */
export function rankRecommendations(candidates, feedbackByType = new Map()) {
  const uniqueCandidates = [...new Set(candidates)].filter(
    (c) => Boolean(RECOMMENDATION_CATALOG[c])
  );

  const scored = uniqueCandidates.map((type) =>
    scoreRecommendation(type, feedbackByType.get(type))
  );

  scored.sort((a, b) => {
    if (a.demoted !== b.demoted) return a.demoted ? 1 : -1;
    if (b.effectiveScore !== a.effectiveScore) {
      return b.effectiveScore - a.effectiveScore;
    }
    const aTime = a.lastCompletedAt ? a.lastCompletedAt.getTime() : 0;
    const bTime = b.lastCompletedAt ? b.lastCompletedAt.getTime() : 0;
    return aTime - bTime;
  });

  return scored;
}

/**
 * Pilih maksimal 3 rekomendasi terurut untuk insight/warning (Lampiran C):
 * - Minimal 1 dari pemicu utama
 * - Jangan tawarkan jenis yang sama dalam 24 jam terakhir (kecuali stok kandidat < 3)
 *
 * @param {{
 *   triggerKey?: string | null,
 *   feedbackByType?: Map<string, Object>,
 *   recentlyOfferedTypes?: Set<string>,
 *   limit?: number
 * }} opts
 */
export function selectRecommendations(opts = {}) {
  const limit = opts.limit ?? 3;
  const feedbackByType = opts.feedbackByType ?? new Map();
  const recentlyOffered = opts.recentlyOfferedTypes ?? new Set();

  const primaryPool =
    (opts.triggerKey && TRIGGER_CANDIDATES[opts.triggerKey]) ||
    ["breathing_478", "micro_break", "sleep_hygiene", "light_walk"];

  const primaryFresh = primaryPool.filter((t) => !recentlyOffered.has(t));
  const secondaryFresh = RECOMMENDATION_TYPES.filter(
    (t) => !primaryPool.includes(t) && !recentlyOffered.has(t)
  );

  const rankedPrimary = rankRecommendations(
    primaryFresh.length > 0 ? primaryFresh : primaryPool,
    feedbackByType
  );
  const rankedSecondary = rankRecommendations(secondaryFresh, feedbackByType);

  // Pastikan minimal 1 dari pemicu utama, lalu gabungkan & urutkan berdasarkan skor personalisasi
  const picked = [];
  if (rankedPrimary.length > 0) {
    picked.push(rankedPrimary[0]);
  }

  const remainingPool = [...rankedPrimary.slice(1), ...rankedSecondary];
  remainingPool.sort((a, b) => {
    if (a.demoted !== b.demoted) return a.demoted ? 1 : -1;
    if (b.effectiveScore !== a.effectiveScore) {
      return b.effectiveScore - a.effectiveScore;
    }
    const aTime = a.lastCompletedAt ? a.lastCompletedAt.getTime() : 0;
    const bTime = b.lastCompletedAt ? b.lastCompletedAt.getTime() : 0;
    return aTime - bTime;
  });

  for (const cand of remainingPool) {
    if (picked.length >= limit) break;
    if (!picked.some((p) => p.recommendationType === cand.recommendationType)) {
      picked.push(cand);
    }
  }

  // Re-sort final selection agar urutan rekomendasi mencerminkan skor personalisasi secara konsisten
  picked.sort((a, b) => {
    if (a.demoted !== b.demoted) return a.demoted ? 1 : -1;
    if (b.effectiveScore !== a.effectiveScore) {
      return b.effectiveScore - a.effectiveScore;
    }
    const aTime = a.lastCompletedAt ? a.lastCompletedAt.getTime() : 0;
    const bTime = b.lastCompletedAt ? b.lastCompletedAt.getTime() : 0;
    return aTime - bTime;
  });

  const personalizationApplied = [...feedbackByType.values()].some(
    (s) => s.total >= 2
  );

  return {
    items: picked.slice(0, limit),
    personalizationApplied,
  };
}
