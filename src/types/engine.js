// ============================================================================
// Mindora — Engine & AI Shared Contract (Frozen D1, JSDoc)
// Owner: A + B (perubahan WAJIB melalui PR + review silang)
// Rujukan: BACKEND-SPLIT.md §4.2, §4.3, §4.4 & PRD §10.1
// ============================================================================

/**
 * @typedef {Object} EngineRunOptions
 * @property {string} userId
 * @property {Date} [now]   - Disuntikkan untuk unit test deterministik
 * @property {boolean} [force] - Abaikan cooldown warning 7 hari jika true
 */

/**
 * @typedef {Object} EnginePayloadMetric
 * @property {'mood' | 'energy' | 'stress' | 'sleep_hours'} name
 * @property {number} center
 * @property {[number, number]} band
 * @property {number[]} recent
 */

/**
 * @typedef {Object} EnginePayloadFinding
 * @property {string} type
 * @property {number} days
 * @property {'above' | 'below'} direction
 */

/**
 * ATURAN KERAS (AC-5.4):
 * EnginePayload TIDAK PERNAH memuat note, display_name, email, atau isi percakapan.
 *
 * @typedef {Object} EnginePayload
 * @property {'id-ID'} locale
 * @property {{ start: string, end: string }} period
 * @property {number} sample_size
 * @property {EnginePayloadMetric[]} metrics
 * @property {EnginePayloadFinding[]} findings
 * @property {string[]} allowed_recommendations
 */

/**
 * @typedef {Object} EngineResult
 * @property {'completed' | 'insufficient_data'} status
 * @property {'insufficient_data' | 'provisional' | 'active'} baselineStatus
 * @property {number} sampleSize
 * @property {Object[]} insights
 * @property {Object[]} warnings
 */

/**
 * @typedef {Object} ExplanationRequest
 * @property {EnginePayload} payload
 * @property {'id-ID'} locale
 */

/**
 * @typedef {Object} ExplanationResult
 * @property {string} text
 * @property {'success' | 'fallback'} status
 * @property {string} [model]
 */

export {};
