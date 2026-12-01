// ============================================================================
// Mindive — Personal Baseline Engine (R-01..R-03)
// Owner: B · Target: D3 (3 Des 2026)
// Rujukan: PRD-Mindive.md §9.2, §9.3
// ============================================================================

/**
 * TODO (D3): Implementasi R-01..R-03
 * - Window 28 hari rolling
 * - n < 7 (dalam 14 hari): status = 'insufficient_data'
 * - 7 <= n < 14 (dalam 28 hari): status = 'provisional'
 * - n >= 14 (dalam 28 hari): status = 'active'
 * - center = median(x), MAD = median(|x - center|)
 * - band = [center - 1.5*MAD, center + 1.5*MAD] dengan lebar_min = 1.0,
 *   clamp [0, 5] untuk mood/energy/stress dan [0, 12] untuk sleep_hours.
 */
export function computeBaselines(_records, _windowDays = 28) {
  return {
    coverageStatus: "insufficient_data",
    sampleSize: 0,
    baselines: [],
  };
}
