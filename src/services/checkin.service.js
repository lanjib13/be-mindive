// ============================================================================
// Mindive — Check-in, Activity & Lifestyle Service
// Owner: B · Rujukan: PRD FR-2, FR-3 · openapi.yml (/checkins, /activities, /lifestyle)
// ============================================================================

import { runAnalysis } from "../engine/index.js";
import { HttpError, resolveDateRange } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { toDateString, toNumber, toRequiredNumber } from "../lib/serialize.js";

function toUtcDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Validasi tanggal check-in (PRD FR-2 & AC-2.6):
 * - Tidak boleh di masa depan (400 INVALID_DATE)
 * - Backfill maksimal H-3 dari hari ini (400 INVALID_DATE)
 */
function assertValidCheckinDate(isoDate, { enforceBackfillLimit = true } = {}) {
  const todayIso = getTodayIso();
  const target = toUtcDate(isoDate);
  const today = toUtcDate(todayIso);

  if (Number.isNaN(target.getTime())) {
    throw new HttpError(400, "INVALID_DATE", "Format tanggal tidak valid.");
  }
  if (target > today) {
    throw new HttpError(
      400,
      "INVALID_DATE",
      "Tanggal check-in tidak boleh di masa depan."
    );
  }
  if (enforceBackfillLimit) {
    const minDate = new Date(today.getTime());
    minDate.setUTCDate(minDate.getUTCDate() - 3);
    if (target < minDate) {
      throw new HttpError(
        400,
        "INVALID_DATE",
        "Check-in hanya dapat diisi untuk hari ini atau maksimal 3 hari sebelumnya (H-3)."
      );
    }
  }
}

function formatActivity(row) {
  return {
    id: row.id,
    user_id: row.userId,
    checkin_id: row.checkinId,
    activity_date: toDateString(row.activityDate),
    category: row.category,
    intensity: row.intensity,
    duration_minutes: row.durationMinutes,
    created_at: row.createdAt.toISOString(),
  };
}

function formatLifestyle(row) {
  return {
    id: row.id,
    user_id: row.userId,
    checkin_id: row.checkinId,
    log_date: toDateString(row.logDate),
    sleep_hours: toRequiredNumber(row.sleepHours, "sleep_hours"),
    sleep_quality: row.sleepQuality,
    screen_before_bed_minutes: row.screenBeforeBedMinutes,
    caffeine_cups: row.caffeineCups,
    created_at: row.createdAt.toISOString(),
  };
}

function formatCheckinSummary(row, lifestyleRow = null) {
  return {
    id: row.id,
    checkin_date: toDateString(row.checkinDate),
    mood_score: row.moodScore,
    energy_score: row.energyScore,
    stress_score: row.stressScore,
    note: row.note,
    sleep_hours: lifestyleRow ? toNumber(lifestyleRow.sleepHours) : null,
    created_at: row.createdAt.toISOString(),
  };
}

function formatCheckinDetail(row) {
  const firstLifestyle = row.lifestyle?.[0] ?? null;
  return {
    ...formatCheckinSummary(row, firstLifestyle),
    activities: (row.activities ?? []).map(formatActivity),
    lifestyle: firstLifestyle ? formatLifestyle(firstLifestyle) : null,
  };
}

function formatInsightSummaryForCheckin(insight) {
  if (!insight) return null;
  const payload = insight.enginePayload ?? {};
  return {
    id: insight.id,
    insight_type: insight.insightType,
    severity: insight.severity,
    ai_status: insight.aiStatus,
    sample_size: insight.sampleSize,
    period: {
      start: insight.periodStart,
      end: insight.periodEnd,
    },
    summary:
      typeof payload.summary === "string"
        ? payload.summary
        : insight.aiExplanation ?? "",
  };
}

function formatWarningForCheckin(warning) {
  if (!warning) return null;
  return {
    id: warning.id,
    insight_id: warning.insightId,
    metric: warning.metric,
    severity: warning.severity,
    status: warning.status,
    window: {
      start: warning.windowStart,
      end: warning.windowEnd,
    },
    baseline_value: warning.baselineValue,
    band: [warning.bandLower, warning.bandUpper],
    current_value: warning.currentValue,
    consecutive_days: warning.consecutiveDays,
    evidence_text: warning.evidenceText,
    evidence: warning.evidence,
    created_at: warning.createdAt,
    resolved_at: warning.resolvedAt,
  };
}

export const checkinService = {
  /**
   * POST /api/checkins — Upsert daily_checkins + activity_logs + lifestyle_logs lalu jalankan engine.
   */
  async createOrUpdateCheckin(userId, input) {
    assertValidCheckinDate(input.checkin_date, { enforceBackfillLimit: true });
    const targetDate = toUtcDate(input.checkin_date);

    const saved = await prisma.$transaction(async (tx) => {
      const checkin = await tx.dailyCheckin.upsert({
        where: {
          userId_checkinDate: {
            userId,
            checkinDate: targetDate,
          },
        },
        update: {
          moodScore: input.mood_score,
          energyScore: input.energy_score,
          stressScore: input.stress_score,
          note: input.note ?? null,
        },
        create: {
          userId,
          checkinDate: targetDate,
          moodScore: input.mood_score,
          energyScore: input.energy_score,
          stressScore: input.stress_score,
          note: input.note ?? null,
        },
      });

      // Ganti aktivitas yang terhubung ke check-in hari ini agar tidak duplikat (AC-2.5)
      await tx.activityLog.deleteMany({
        where: {
          userId,
          OR: [{ checkinId: checkin.id }, { activityDate: targetDate }],
        },
      });

      await tx.activityLog.createMany({
        data: input.activities.map((a) => ({
          userId,
          checkinId: checkin.id,
          activityDate: targetDate,
          category: a.category,
          intensity: a.intensity,
          durationMinutes: a.duration_minutes ?? null,
        })),
      });

      await tx.lifestyleLog.upsert({
        where: {
          userId_logDate: {
            userId,
            logDate: targetDate,
          },
        },
        update: {
          checkinId: checkin.id,
          sleepHours: input.lifestyle.sleep_hours,
          sleepQuality: input.lifestyle.sleep_quality ?? null,
          screenBeforeBedMinutes:
            input.lifestyle.screen_before_bed_minutes ?? null,
          caffeineCups: input.lifestyle.caffeine_cups ?? null,
        },
        create: {
          userId,
          checkinId: checkin.id,
          logDate: targetDate,
          sleepHours: input.lifestyle.sleep_hours,
          sleepQuality: input.lifestyle.sleep_quality ?? null,
          screenBeforeBedMinutes:
            input.lifestyle.screen_before_bed_minutes ?? null,
          caffeineCups: input.lifestyle.caffeine_cups ?? null,
        },
      });

      return tx.dailyCheckin.findFirst({
        where: { id: checkin.id, userId },
        include: {
          activities: { orderBy: { createdAt: "asc" } },
          lifestyle: { take: 1 },
        },
      });
    });

    const engineResult = await runAnalysis({ userId });

    return {
      checkin: formatCheckinDetail(saved),
      analysis: {
        status: engineResult.status,
        baseline_status: engineResult.baselineStatus,
        insight: formatInsightSummaryForCheckin(engineResult.insights[0] ?? null),
        warning: formatWarningForCheckin(engineResult.warnings[0] ?? null),
      },
    };
  },

  /**
   * GET /api/checkins — Riwayat check-in terpaginasi (terbaru dulu, default 30 hari, limit 20).
   */
  async listCheckins(userId, { from, to, page = 1, limit = 20 }) {
    const { fromDate, toDate } = resolveDateRange(from, to, 30);
    const skip = (page - 1) * limit;

    const where = {
      userId,
      checkinDate: { gte: fromDate, lte: toDate },
    };

    const [rows, total] = await Promise.all([
      prisma.dailyCheckin.findMany({
        where,
        include: { lifestyle: { take: 1 } },
        orderBy: { checkinDate: "desc" },
        skip,
        take: limit,
      }),
      prisma.dailyCheckin.count({ where }),
    ]);

    return {
      items: rows.map((r) => formatCheckinSummary(r, r.lifestyle[0] ?? null)),
      page,
      limit,
      total,
    };
  },

  /**
   * GET /api/checkins/:id
   */
  async getCheckinById(userId, id) {
    const row = await prisma.dailyCheckin.findFirst({
      where: { id, userId },
      include: {
        activities: { orderBy: { createdAt: "asc" } },
        lifestyle: { take: 1 },
      },
    });
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Catatan check-in tidak ditemukan.");
    }
    return formatCheckinDetail(row);
  },

  /**
   * PATCH /api/checkins/:id
   */
  async updateCheckin(userId, id, input) {
    const existing = await prisma.dailyCheckin.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Catatan check-in tidak ditemukan.");
    }

    const updated = await prisma.dailyCheckin.update({
      where: { id: existing.id },
      data: {
        ...(input.mood_score !== undefined ? { moodScore: input.mood_score } : {}),
        ...(input.energy_score !== undefined
          ? { energyScore: input.energy_score }
          : {}),
        ...(input.stress_score !== undefined
          ? { stressScore: input.stress_score }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
      include: {
        activities: { orderBy: { createdAt: "asc" } },
        lifestyle: { take: 1 },
      },
    });

    try {
      await runAnalysis({ userId });
    } catch {
      // Kegagalan analisis non-fatal agar penyimpanan catatan tetap berhasil
    }

    return formatCheckinDetail(updated);
  },

  /**
   * DELETE /api/checkins/:id
   */
  async deleteCheckin(userId, id) {
    const result = await prisma.dailyCheckin.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw new HttpError(404, "NOT_FOUND", "Catatan check-in tidak ditemukan.");
    }
  },

  // ---------------------------- Activities ---------------------------------

  async listActivities(userId, { from, to }) {
    const { fromDate, toDate } = resolveDateRange(from, to, 30);
    const rows = await prisma.activityLog.findMany({
      where: {
        userId,
        activityDate: { gte: fromDate, lte: toDate },
      },
      orderBy: [{ activityDate: "desc" }, { createdAt: "desc" }],
    });
    return { items: rows.map(formatActivity) };
  },

  async createActivity(userId, input) {
    assertValidCheckinDate(input.activity_date, { enforceBackfillLimit: false });
    const targetDate = toUtcDate(input.activity_date);

    const matchingCheckin = await prisma.dailyCheckin.findUnique({
      where: { userId_checkinDate: { userId, checkinDate: targetDate } },
      select: { id: true },
    });

    const created = await prisma.activityLog.create({
      data: {
        userId,
        checkinId: matchingCheckin?.id ?? null,
        activityDate: targetDate,
        category: input.category,
        intensity: input.intensity,
        durationMinutes: input.duration_minutes ?? null,
      },
    });

    return formatActivity(created);
  },

  async deleteActivity(userId, id) {
    const result = await prisma.activityLog.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw new HttpError(404, "NOT_FOUND", "Catatan aktivitas tidak ditemukan.");
    }
  },

  // ---------------------------- Lifestyle ----------------------------------

  async listLifestyle(userId, { from, to }) {
    const { fromDate, toDate } = resolveDateRange(from, to, 30);
    const rows = await prisma.lifestyleLog.findMany({
      where: {
        userId,
        logDate: { gte: fromDate, lte: toDate },
      },
      orderBy: { logDate: "desc" },
    });
    return { items: rows.map(formatLifestyle) };
  },

  async createOrUpdateLifestyle(userId, input) {
    assertValidCheckinDate(input.log_date, { enforceBackfillLimit: false });
    const targetDate = toUtcDate(input.log_date);

    const matchingCheckin = await prisma.dailyCheckin.findUnique({
      where: { userId_checkinDate: { userId, checkinDate: targetDate } },
      select: { id: true },
    });

    const row = await prisma.lifestyleLog.upsert({
      where: { userId_logDate: { userId, logDate: targetDate } },
      update: {
        checkinId: matchingCheckin?.id ?? undefined,
        sleepHours: input.sleep_hours,
        sleepQuality: input.sleep_quality ?? null,
        screenBeforeBedMinutes: input.screen_before_bed_minutes ?? null,
        caffeineCups: input.caffeine_cups ?? null,
      },
      create: {
        userId,
        checkinId: matchingCheckin?.id ?? null,
        logDate: targetDate,
        sleepHours: input.sleep_hours,
        sleepQuality: input.sleep_quality ?? null,
        screenBeforeBedMinutes: input.screen_before_bed_minutes ?? null,
        caffeineCups: input.caffeine_cups ?? null,
      },
    });

    try {
      await runAnalysis({ userId });
    } catch {
      // Kegagalan analisis non-fatal agar penyimpanan catatan tetap berhasil
    }

    return formatLifestyle(row);
  },

  async updateLifestyle(userId, id, input) {
    const existing = await prisma.lifestyleLog.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Catatan kebiasaan tidak ditemukan.");
    }

    const updated = await prisma.lifestyleLog.update({
      where: { id: existing.id },
      data: {
        ...(input.sleep_hours !== undefined
          ? { sleepHours: input.sleep_hours }
          : {}),
        ...(input.sleep_quality !== undefined
          ? { sleepQuality: input.sleep_quality }
          : {}),
        ...(input.screen_before_bed_minutes !== undefined
          ? { screenBeforeBedMinutes: input.screen_before_bed_minutes }
          : {}),
        ...(input.caffeine_cups !== undefined
          ? { caffeineCups: input.caffeine_cups }
          : {}),
      },
    });

    try {
      await runAnalysis({ userId });
    } catch {
      // Kegagalan analisis non-fatal agar penyimpanan catatan tetap berhasil
    }

    return formatLifestyle(updated);
  },
};
