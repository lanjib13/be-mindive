// ============================================================================
// Mindive — Weekly Reflection Service
// Owner: B · Rujukan: PRD FR-10 · openapi.yml (/reflections/weekly, /reflections/weekly/generate)
// ============================================================================

import { HttpError } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { toDateString, toNumber } from "../lib/serialize.js";
import { mean, roundTo } from "../lib/stats.js";
import { computeStreak } from "./dashboard.service.js";

function toUtcDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function shiftDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Ambil tanggal hari Senin (ISO week start) untuk suatu tanggal.
 */
function getWeekStartIso(date = new Date()) {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const day = d.getUTCDay(); // 0=Min, 1=Sen, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function buildReflectionQuestions(summary) {
  if (summary.low_data) {
    return [
      "Minggu ini catatanmu masih singkat — kapan waktu paling nyaman bagimu untuk check-in 1 menit setiap hari?",
      "Satu hal kecil apa yang paling membuatmu merasa lega minggu ini?",
    ];
  }

  const questions = [
    "Apa satu hal yang membuat energimu terasa lebih baik minggu ini?",
    "Kapan kamu merasa paling tenang dalam 7 hari terakhir?",
  ];

  if (summary.avg_sleep_hours !== null && summary.avg_sleep_hours < 6.5) {
    questions.push(
      "Jam tidur rata-ratamu tercatat di bawah 6,5 jam — langkah kecil apa yang paling mungkin dicoba sebelum tidur malam ini?"
    );
  } else if (summary.stress_delta !== null && summary.stress_delta > 0.3) {
    questions.push(
      "Skor stres minggu ini tercatat sedikit lebih tinggi dari minggu lalu — aktivitas mana yang paling menyita tenagamu?"
    );
  } else {
    questions.push(
      "Kebiasaan kecil apa dari minggu ini yang ingin tetap kamu pertahankan minggu depan?"
    );
  }

  return questions;
}

function formatReflection(row) {
  const rawSummary =
    row.summary && typeof row.summary === "object" ? { ...row.summary } : {};
  const rawNotes =
    rawSummary._notes && typeof rawSummary._notes === "object"
      ? rawSummary._notes
      : {};
  delete rawSummary._notes;

  return {
    week_start: toDateString(row.weekStart),
    summary: rawSummary,
    reflection_questions: row.reflectionQuestions,
    notes: rawNotes,
    generated_at: row.generatedAt.toISOString(),
  };
}

export const reflectionService = {
  /**
   * GET /api/reflections/weekly — Daftar refleksi mingguan (atau minggu spesifik jika week_start diberikan).
   */
  async listWeeklyReflections(userId, { week_start } = {}) {
    if (week_start) {
      const row = await prisma.weeklyReflection.findUnique({
        where: {
          userId_weekStart: {
            userId,
            weekStart: toUtcDate(week_start),
          },
        },
      });
      return { items: row ? [formatReflection(row)] : [] };
    }

    const rows = await prisma.weeklyReflection.findMany({
      where: { userId },
      orderBy: { weekStart: "desc" },
      take: 12,
    });

    return { items: rows.map(formatReflection) };
  },

  /**
   * POST /api/reflections/weekly/generate — Hitung & simpan idempoten refleksi mingguan.
   */
  async generateWeeklyReflection(userId, { week_start } = {}) {
    const weekStartIso = week_start ?? getWeekStartIso(new Date());
    const weekEndIso = shiftDate(weekStartIso, 6);
    const prevWeekStartIso = shiftDate(weekStartIso, -7);
    const prevWeekEndIso = shiftDate(weekStartIso, -1);

    const [
      existingReflection,
      thisWeekCheckins,
      prevWeekCheckins,
      thisWeekLifestyle,
      thisWeekPlans,
      thisWeekFeedback,
    ] = await Promise.all([
      prisma.weeklyReflection.findUnique({
        where: {
          userId_weekStart: {
            userId,
            weekStart: toUtcDate(weekStartIso),
          },
        },
        select: { summary: true },
      }),
      prisma.dailyCheckin.findMany({
        where: {
          userId,
          checkinDate: {
            gte: toUtcDate(weekStartIso),
            lte: toUtcDate(weekEndIso),
          },
        },
        orderBy: { checkinDate: "asc" },
      }),
      prisma.dailyCheckin.findMany({
        where: {
          userId,
          checkinDate: {
            gte: toUtcDate(prevWeekStartIso),
            lte: toUtcDate(prevWeekEndIso),
          },
        },
      }),
      prisma.lifestyleLog.findMany({
        where: {
          userId,
          logDate: {
            gte: toUtcDate(weekStartIso),
            lte: toUtcDate(weekEndIso),
          },
        },
      }),
      prisma.recoveryPlan.findMany({
        where: {
          userId,
          createdAt: {
            gte: toUtcDate(weekStartIso),
            lte: new Date(`${weekEndIso}T23:59:59.999Z`),
          },
        },
      }),
      prisma.recoveryFeedback.findMany({
        where: {
          userId,
          createdAt: {
            gte: toUtcDate(weekStartIso),
            lte: new Date(`${weekEndIso}T23:59:59.999Z`),
          },
        },
      }),
    ]);

    const delta = (currArr, prevArr) => {
      const c = mean(currArr);
      const p = mean(prevArr);
      if (c === null || p === null) return null;
      return roundTo(c - p, 2);
    };

    const avgOf = (arr) => {
      const m = mean(arr);
      return m !== null ? roundTo(m, 1) : null;
    };

    const sleepValues = thisWeekLifestyle
      .map((l) => toNumber(l.sleepHours))
      .filter((v) => v !== null);
    const avgSleep = mean(sleepValues);

    const datesDesc = thisWeekCheckins
      .map((c) => toDateString(c.checkinDate))
      .sort((a, b) => b.localeCompare(a));

    const todayIso = toDateString(new Date());
    const streakAnchor = weekEndIso > todayIso ? todayIso : weekEndIso;

    const existingNotes =
      existingReflection?.summary &&
      typeof existingReflection.summary === "object" &&
      existingReflection.summary._notes &&
      typeof existingReflection.summary._notes === "object"
        ? existingReflection.summary._notes
        : {};

    const summary = {
      days_recorded: thisWeekCheckins.length,
      streak: computeStreak(datesDesc, streakAnchor),
      avg_mood: avgOf(thisWeekCheckins.map((c) => c.moodScore)),
      avg_energy: avgOf(thisWeekCheckins.map((c) => c.energyScore)),
      avg_stress: avgOf(thisWeekCheckins.map((c) => c.stressScore)),
      mood_delta: delta(
        thisWeekCheckins.map((c) => c.moodScore),
        prevWeekCheckins.map((c) => c.moodScore)
      ),
      energy_delta: delta(
        thisWeekCheckins.map((c) => c.energyScore),
        prevWeekCheckins.map((c) => c.energyScore)
      ),
      stress_delta: delta(
        thisWeekCheckins.map((c) => c.stressScore),
        prevWeekCheckins.map((c) => c.stressScore)
      ),
      avg_sleep_hours: avgSleep !== null ? roundTo(avgSleep, 1) : null,
      plans_selected: thisWeekPlans.filter((p) => p.selectedAt !== null).length,
      plans_completed: thisWeekPlans.filter((p) => p.status === "completed")
        .length,
      feedback_helpful: thisWeekFeedback.filter((f) => f.helpful).length,
      low_data: thisWeekCheckins.length < 3,
    };

    const summaryForDb = {
      ...summary,
      ...(Object.keys(existingNotes).length > 0 ? { _notes: existingNotes } : {}),
    };

    const reflectionQuestions = buildReflectionQuestions(summary);

    const saved = await prisma.weeklyReflection.upsert({
      where: {
        userId_weekStart: {
          userId,
          weekStart: toUtcDate(weekStartIso),
        },
      },
      update: {
        summary: summaryForDb,
        reflectionQuestions,
        generatedAt: new Date(),
      },
      create: {
        userId,
        weekStart: toUtcDate(weekStartIso),
        summary: summaryForDb,
        reflectionQuestions,
      },
    });

    return formatReflection(saved);
  },

  /**
   * PATCH /api/reflections/weekly/:weekStart/notes — Simpan jawaban/catatan refleksi mingguan pengguna.
   */
  async saveReflectionNotes(userId, weekStartIso, notes) {
    const existing = await prisma.weeklyReflection.findUnique({
      where: {
        userId_weekStart: {
          userId,
          weekStart: toUtcDate(weekStartIso),
        },
      },
    });
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Refleksi mingguan tidak ditemukan.");
    }

    const cleanedNotes = {};
    for (const [key, value] of Object.entries(notes ?? {})) {
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.length > 0) {
          cleanedNotes[key] = trimmed;
        }
      }
    }

    const baseSummary =
      existing.summary && typeof existing.summary === "object"
        ? { ...existing.summary }
        : {};
    delete baseSummary._notes;

    const updated = await prisma.weeklyReflection.update({
      where: { id: existing.id },
      data: {
        summary: {
          ...baseSummary,
          _notes: cleanedNotes,
        },
      },
    });

    return formatReflection(updated);
  },
};
