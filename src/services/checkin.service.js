// ============================================================================
// Mindive — Check-in, Activity & Lifestyle Service
// Owner: B · Target: D2 (2 Des 2026)
// Rujukan: PRD FR-2, FR-3 · openapi.yml (/checkins, /activities, /lifestyle)
// ============================================================================

// TODO (D2): Implementasi upsert daily_checkins + activity_logs + lifestyle_logs
// dalam satu transaksi Prisma, validasi tanggal (maks H-3, tidak boleh masa depan),
// filter wajib `userId` dari JWT, dan panggil `runAnalysis({ userId })` setelah simpan.

export const checkinService = {};
