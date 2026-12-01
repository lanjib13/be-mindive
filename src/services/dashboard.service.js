// ============================================================================
// Mindive — Wellbeing Dashboard Service
// Owner: B · Target: D5 (5 Des 2026)
// Rujukan: PRD FR-4 · openapi.yml (/dashboard/summary)
//
// ATURAN (AC-4.4): Dashboard TIDAK memanggil Gemini secara langsung;
// hanya membaca hasil tersimpan dari DB.
// ============================================================================

// TODO (D5): Agregasi streak, baseline_status, 3 seri grafik (mood, energy_stress,
// sleep untuk rentang 7/14/30 hari), latest_insight, active_warning, active_plan,
// dan empty_state (riwayat < 2 check-in).

export const dashboardService = {};
