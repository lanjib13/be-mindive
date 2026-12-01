// ============================================================================
// Mindive — Early Warning Service
// Owner: B · Rujukan: PRD FR-7 · openapi.yml (/warnings, /warnings/:id)
// ============================================================================

import { HttpError } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { toDateString, toRequiredNumber } from "../lib/serialize.js";

export function formatWarning(row) {
  const evidence = row.evidence ?? {};
  return {
    id: row.id,
    insight_id: row.insightId,
    metric: row.metric,
    severity: row.severity,
    status: row.status,
    window: {
      start: toDateString(row.windowStart),
      end: toDateString(row.windowEnd),
    },
    baseline_value: toRequiredNumber(row.baselineValue, "baseline_value"),
    band: [
      toRequiredNumber(row.bandLower, "band_lower"),
      toRequiredNumber(row.bandUpper, "band_upper"),
    ],
    current_value: toRequiredNumber(row.currentValue, "current_value"),
    consecutive_days: row.consecutiveDays,
    evidence_text:
      typeof evidence.evidence_text === "string"
        ? evidence.evidence_text
        : `${row.consecutiveDays} catatan menunjukkan deviasi pada metrik ${row.metric}.`,
    evidence,
    created_at: row.createdAt.toISOString(),
    resolved_at: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

export const warningService = {
  /**
   * GET /api/warnings — Daftar early warning milik userId (filter status opsional, terpaginasi).
   */
  async listWarnings(userId, { status, page = 1, limit = 20 }) {
    const where = {
      userId,
      ...(status ? { status } : {}),
    };
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      prisma.earlyWarning.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.earlyWarning.count({ where }),
    ]);

    return {
      items: rows.map(formatWarning),
      page,
      limit,
      total,
    };
  },

  /**
   * PATCH /api/warnings/:id — Ubah status warning (acknowledge atau resolved) milik userId (AC-7.5).
   */
  async updateWarningStatus(userId, id, status) {
    const existing = await prisma.earlyWarning.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Peringatan dini tidak ditemukan.");
    }

    const updated = await prisma.earlyWarning.update({
      where: { id: existing.id },
      data: {
        status,
        ...(status === "resolved" ? { resolvedAt: new Date() } : {}),
      },
    });

    return formatWarning(updated);
  },
};
