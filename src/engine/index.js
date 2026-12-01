// ============================================================================
// Mindive — Wellbeing Engine Entry Point
// Owner: B (dipakai A saat integrasi AI Companion & POST /api/analysis/run)
// Rujukan: BACKEND-SPLIT.md §4.2, PRD-Mindive.md §9.7
//
// STATUS: Stub D1 (mengembalikan `insufficient_data` agar Role A dapat
// mengerjakan modul AI tanpa menunggu engine selesai).
// Implementasi penuh: D3–D5 (baseline -> warning -> insight -> payload -> AI).
// ============================================================================

/**
 * @param {import('../types/engine.js').EngineRunOptions} _opts
 * @returns {Promise<import('../types/engine.js').EngineResult>}
 */
export async function runAnalysis(_opts) {
  return {
    status: "insufficient_data",
    baselineStatus: "insufficient_data",
    sampleSize: 0,
    insights: [],
    warnings: [],
  };
}
