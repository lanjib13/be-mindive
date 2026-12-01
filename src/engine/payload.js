// ============================================================================
// Mindora — EnginePayload Builder (PII-Free AI Contract)
// Owner: B · Target: D5 (5 Des 2026)
// Rujukan: BACKEND-SPLIT.md §4.4, PRD-Mindora.md §10.1 (AC-5.4)
//
// ATURAN KERAS:
// EnginePayload TIDAK PERNAH memuat `note`, `display_name`, `email`, atau
// teks bebas apa pun dari pengguna.
// ============================================================================

/**
 * TODO (D5): Susun EnginePayload numerik terstruktur dari hasil baseline,
 * insight, warning, dan daftar rekomendasi yang diperbolehkan.
 * @param {{
 *   periodStart: string,
 *   periodEnd: string,
 *   sampleSize: number,
 *   records: Object[],
 *   baselines: Object[],
 *   insights: Object[],
 *   warnings: Object[],
 *   allowedRecommendations: string[]
 * }} params
 * @returns {import('../types/engine.js').EnginePayload}
 */
export function buildEnginePayload(params) {
  return {
    locale: "id-ID",
    period: {
      start: params.periodStart,
      end: params.periodEnd,
    },
    sample_size: params.sampleSize,
    metrics: (params.baselines ?? []).map((b) => ({
      name: b.metric,
      center: b.centerValue,
      band: [b.bandLower, b.bandUpper],
      recent: [],
    })),
    findings: [],
    allowed_recommendations: [...(params.allowedRecommendations ?? [])],
  };
}
