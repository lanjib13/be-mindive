// ============================================================================
// Mindora — Adaptive Recovery Personalization Engine (§9.6)
// Owner: B · Target: D6 (6 Des 2026)
// Rujukan: PRD-Mindora.md §9.6, FR-8, Lampiran C
// ============================================================================

/**
 * TODO (D6): Implementasi formula personalisasi §9.6
 * - total < 2 => adjustment = 0
 * - adjustment = (helpful - not_helpful) / (total + 2)
 * - condition_change === 'worse' => penalti -0.5 tambahan
 * - effective = base_score * (1 + 0.5 * adjustment)
 * - adjustment <= -0.5 => demoted (turun ke bawah, butuh 2 feedback positif beruntun untuk pulih)
 * - Tie-breaker: last_completed_at paling lama (atau null terlebih dahulu)
 */
export function rankRecommendations(_candidates, _feedbackByType) {
  return [];
}
