export const RATE_LIMITS = Object.freeze({
  login: { windowMs: 15 * 60 * 1000, limit: 10 },
  auth: { windowMs: 15 * 60 * 1000, limit: 30 },
  ai: { windowMs: 60 * 60 * 1000, limit: 20 },
});

export const ENGINE_THRESHOLDS = Object.freeze({
  minSample: Number(process.env.ENGINE_MIN_SAMPLE || 7),
  windowDays: Number(process.env.ENGINE_WINDOW_DAYS || 28),
  warningCooldownDays: Number(process.env.WARNING_COOLDOWN_DAYS || 7),
});
