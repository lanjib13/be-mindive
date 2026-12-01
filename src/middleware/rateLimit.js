const buckets = new Map();

export function rateLimit({ windowMs, limit, keyPrefix = "default" }) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}:${req.body?.email || ""}`;
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= limit) {
      res.set("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Terlalu banyak percobaan. Silakan coba lagi nanti.",
          details: { retry_after_seconds: Math.ceil((bucket.resetAt - now) / 1000) },
        },
      });
    }

    bucket.count += 1;
    next();
  };
}
