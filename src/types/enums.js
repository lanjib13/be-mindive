// ============================================================================
// Mindive — Shared Enum Constants (Plain JavaScript)
// Sumber kebenaran: schema.sql (CHECK constraints) & openapi.yml
// ============================================================================

export const ROLES = Object.freeze(["user", "admin"]);

export const ACTIVITY_PROFILES = Object.freeze([
  "student",
  "worker",
  "general",
  "other",
]);

export const ACTIVITY_CATEGORIES = Object.freeze([
  "work",
  "study",
  "exercise",
  "social",
  "rest",
  "homework",
  "other",
]);

export const METRICS = Object.freeze([
  "mood",
  "energy",
  "stress",
  "sleep_hours",
]);

export const BASELINE_STATUSES = Object.freeze(["provisional", "active"]);

export const COVERAGE_STATUSES = Object.freeze([
  "insufficient_data",
  "provisional",
  "active",
]);

export const INSIGHT_TYPES = Object.freeze([
  "mood_energy_link",
  "stress_sleep_link",
  "activity_load_pattern",
  "rest_deficit_pattern",
  "recovery_trend",
]);

export const AI_STATUSES = Object.freeze([
  "pending",
  "success",
  "fallback",
  "failed",
]);

export const INSIGHT_SEVERITIES = Object.freeze(["info", "watch", "alert"]);

export const WARNING_SEVERITIES = Object.freeze(["watch", "alert"]);

export const WARNING_STATUSES = Object.freeze([
  "active",
  "acknowledged",
  "resolved",
]);

export const RECOMMENDATION_TYPES = Object.freeze([
  "breathing_478",
  "micro_break",
  "sleep_hygiene",
  "journaling_5min",
  "light_walk",
  "screen_curfew",
  "task_triage",
  "social_connect",
  "hydration_meal",
  "wind_down_routine",
]);

export const PLAN_STATUSES = Object.freeze([
  "suggested",
  "selected",
  "in_progress",
  "completed",
  "skipped",
  "expired",
]);

export const CONDITION_CHANGES = Object.freeze(["better", "same", "worse"]);

export const CONSENT_TYPES = Object.freeze([
  "privacy",
  "ai_data",
  "analytics",
]);

export const AI_ROLES = Object.freeze(["user", "assistant"]);

export const CONTENT_CATEGORIES = Object.freeze([
  "article",
  "emergency_contact",
  "professional_reference",
]);

export const AVATAR_CHARACTERS = Object.freeze([
  "calm",
  "happy",
  "joyful",
  "focused",
  "neutral",
  "tired",
  "anxious",
  "stressed",
  "drained",
]);

export const DEFAULT_AVATAR_CHARACTER = "calm";

export function resolveAvatarCharacter(value) {
  return typeof value === "string" && AVATAR_CHARACTERS.includes(value)
    ? value
    : DEFAULT_AVATAR_CHARACTER;
}
