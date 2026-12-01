const SENSITIVE_KEYS = ["password", "new_password", "access_token", "refresh_token"];

function redact(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redact);
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) =>
      [key, SENSITIVE_KEYS.includes(key.toLowerCase()) ? "[REDACTED]" : redact(child)],
    ),
  );
}

export const logger = {
  info(message, data) {
    console.log(JSON.stringify({ level: "info", message, ...(data ? { data: redact(data) } : {}) }));
  },
  warn(message, data) {
    console.warn(JSON.stringify({ level: "warn", message, ...(data ? { data: redact(data) } : {}) }));
  },
  error(message, data) {
    console.error(JSON.stringify({ level: "error", message, ...(data ? { data: redact(data) } : {}) }));
  },
};
