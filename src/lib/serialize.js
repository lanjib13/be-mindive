// ============================================================================
// Mindive — Serialization Helpers (Prisma Decimal & Date -> OpenAPI JSON)
// Owner: B (rujukan prisma/README.md §4.2)
// ============================================================================

/**
 * Konversi Prisma Decimal / numeric menjadi JS number.
 * WAJIB dipakai sebelum mengirim kolom `numeric` sebagai JSON agar tidak
 * berubah menjadi string saat JSON.stringify.
 * @param {unknown} value
 * @returns {number | null}
 */
export function toNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  if (typeof value === "object" && typeof value.toNumber === "function") {
    return value.toNumber();
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Konversi nilai non-null Prisma Decimal / numeric ke number.
 * @param {unknown} value
 * @param {string} [fieldName="value"]
 * @returns {number}
 */
export function toRequiredNumber(value, fieldName = "value") {
  const num = toNumber(value);
  if (num === null) {
    throw new Error(`Expected numeric value for ${fieldName}`);
  }
  return num;
}

/**
 * Format Date menjadi string tanggal YYYY-MM-DD (UTC) sesuai konvensi openapi.yml.
 * @param {Date} date
 * @returns {string}
 */
export function toDateString(date) {
  return date.toISOString().slice(0, 10);
}
