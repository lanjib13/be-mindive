// ============================================================================
// Mindive — EnginePayload Builder (PII-Free AI Contract)
// Owner: B · Rujukan: BACKEND-SPLIT.md §4.4, PRD-Mindive.md §10.1 (AC-5.4)
//
// ATURAN KERAS:
// EnginePayload TIDAK PERNAH memuat `note`, `display_name`, `email`, atau
// teks bebas apa pun dari pengguna.
// ============================================================================

const METRIC_EXTRACTORS = {
  mood: (r) => r.moodScore,
  energy: (r) => r.energyScore,
  stress: (r) => r.stressScore,
  sleep_hours: (r) => r.sleepHours,
};

/**
 * Susun EnginePayload numerik terstruktur dari hasil baseline, insight, warning,
 * dan daftar rekomendasi yang diperbolehkan.
 *
 * @param {{
 *   periodStart: string,
 *   periodEnd: string,
 *   sampleSize: number,
 *   records: Object[],
 *   baselines: Object[],
 *   insights?: Object[],
 *   warnings?: Object[],
 *   allowedRecommendations: string[]
 * }} params
 * @returns {import('../types/engine.js').EnginePayload}
 */
export function buildEnginePayload(params) {
  const sorted = [...(params.records ?? [])].sort((a, b) =>
    a.checkinDate.localeCompare(b.checkinDate)
  );
  const recent5 = sorted.slice(-5);

  const metrics = (params.baselines ?? []).map((b) => {
    const extract = METRIC_EXTRACTORS[b.metric];
    const recent = extract
      ? recent5
          .map(extract)
          .filter((v) => typeof v === "number" && !Number.isNaN(v))
      : [];

    return {
      name: b.metric,
      center: Number(b.centerValue),
      band: [Number(b.bandLower), Number(b.bandUpper)],
      recent,
    };
  });

  const findings = [];
  for (const w of params.warnings ?? []) {
    findings.push({
      type: `${w.metric}_deviation`,
      days: Number(w.consecutiveDays),
      direction: w.direction,
    });
  }
  for (const ins of params.insights ?? []) {
    findings.push({
      type: ins.insightType,
      days: Number(ins.days ?? ins.sampleSize),
      direction: ins.direction ?? "below",
    });
  }

  return {
    locale: "id-ID",
    period: {
      start: params.periodStart,
      end: params.periodEnd,
    },
    sample_size: Number(params.sampleSize),
    metrics,
    findings,
    allowed_recommendations: [...(params.allowedRecommendations ?? [])],
  };
}
