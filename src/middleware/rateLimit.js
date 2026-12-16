const buckets = new Map();
const MAX_BUCKETS = 1000;

function pruneExpiredBuckets(now) {
  for (const [k, v] of buckets.entries()) {
    if (now >= v.resetAt) {
      buckets.delete(k);
    }
  }
}

export function rateLimit({ windowMs, limit, keyPrefix = "default" }) {
  return (req, res, next) => {
    const now = Date.now();
    if (buckets.size > MAX_BUCKETS) {
      pruneExpiredBuckets(now);
    }

    const actor = req.auth?.userId || req.ip || req.socket.remoteAddress || "unknown";
    const emailPart = !req.auth?.userId && req.body?.email ? `:${String(req.body.email).toLowerCase()}` : "";
    const key = `${keyPrefix}:${actor}${emailPart}`;

    const bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Terlalu banyak percobaan. Silakan coba lagi nanti.",
          details: { retry_after_seconds: retryAfter },
        },
      });
    }

    bucket.count += 1;
    next();
  };
}
