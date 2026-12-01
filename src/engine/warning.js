// ============================================================================
// Mindora — Early Warning Engine (R-06..R-08)
// Owner: B · Target: D4 (4 Des 2026)
// Rujukan: PRD-Mindora.md §9.5 & FR-7
// ============================================================================

/**
 * TODO (D4): Implementasi R-06..R-08
 * - Hanya aktif bila baseline berstatus 'active' dan >= 3 check-in dalam 7 hari terakhir
 * - Ambil 5 check-in terakhir dalam 7 hari terakhir
 * - >= 3 dari 5 di luar band dengan arah sama & >= 3 tanggal berbeda
 * - Severity: 3 hari = 'watch', >= 4 hari atau (3 hari & avg dev >= 2*MAD) = 'alert'
 * - Jika MAD > 1.5 turunkan severity satu tingkat
 * - Cooldown 7 hari per metrik kecuali severity naik (watch -> alert)
 * - Auto-resolve bila 3 check-in terakhir kembali di dalam band
 */
export function evaluateWarnings(_records, _baselines) {
  return [];
}
