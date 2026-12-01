// ============================================================================
// Mindora — AuthContext Contract (JSDoc)
// Owner: A (dipakai B di semua route lewat req.auth.userId)
// Rujukan: BACKEND-SPLIT.md §4.1
//
// ATURAN KERAS:
// userId HANYA boleh dibaca dari req.auth.userId (JWT).
// DILARANG membaca user_id dari req.body, req.query, atau req.params.
// ============================================================================

/**
 * @typedef {Object} AuthContext
 * @property {string} userId
 * @property {'user' | 'admin'} role
 * @property {string} email
 * @property {boolean} onboardingCompleted
 */

export {};
