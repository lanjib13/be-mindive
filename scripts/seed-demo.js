// ============================================================================
// Mindora — Demo Data Seeder (26 Check-ins + 1 Active Alert Pattern)
// Owner: B · Target: D8 (8 Des 2026)
// Rujukan: PRD-Mindora.md §14.3, BACKEND-SPLIT.md §3
//
// Jalankan dengan: npm run seed:demo
// ============================================================================

import "dotenv/config";

async function main() {
  // TODO (D8): Seed akun demo dengan:
  // - 26 check-in harian + activity_logs + lifestyle_logs
  // - Baseline energi stabil (median=3, MAD=0.5, band [2.25, 3.75])
  // - 5 check-in terakhir dengan pola 4/5 deviasi energi di bawah band -> trigger `alert`
  // - Jalankan runAnalysis({ userId }) untuk menghasilkan baseline, insight, dan warning
  console.log("[seed-demo] Skeleton siap — implementasi dijadwalkan pada D8.");
}

main().catch((err) => {
  console.error("[seed-demo] Error:", err);
  process.exit(1);
});
