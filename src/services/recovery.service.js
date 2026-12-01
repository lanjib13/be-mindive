// ============================================================================
// Mindora — Recovery Plan & Feedback Service
// Owner: B · Target: D6 (6 Des 2026)
// Rujukan: PRD FR-8 · openapi.yml (/recovery/plans, /recovery/plans/:id/feedback)
// ============================================================================

// TODO (D6): Buat plan (expires_at = +72 jam), update status (selected -> in_progress
// -> completed/skipped), auto-expire, dan simpan recovery_feedback (tolak 409 PLAN_EXPIRED).

export const recoveryService = {};
