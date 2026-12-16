// ============================================================================
// Mindive — Wellbeing Dashboard Service
// Owner: B · Rujukan: PRD FR-4 · openapi.yml (/dashboard/summary)
//
// ATURAN KERAS (AC-4.4):
// Dashboard TIDAK memanggil Gemini secara langsung; hanya membaca hasil tersimpan.
// ============================================================================

import { getEngineConfig, resolveCoverageStatus } from "../engine/baseline.js";
import { prisma } from "../lib/prisma.js";
import { toDateString, toNumber } from "../lib/serialize.js";
import { formatInsightSummary } from "./insight.service.js";
import { formatRecoveryPlan } from "./recovery.service.js";
import { formatWarning } from "./warning.service.js";

function toUtcDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function shiftDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Hitung streak harian berturut-turut sampai hari ini (atau kemarin jika hari ini belum check-in).
 * @param {string[]} sortedDescDates - Tanggal YYYY-MM-DD unik terurut menurun
 * @param {string} todayIso
 */
export function computeStreak(sortedDescDates, todayIso) {
  if (!sortedDescDates || sortedDescDates.length === 0) return 0;
  const dateSet = new Set(sortedDescDates);

  let cursor = todayIso;
  if (!dateSet.has(cursor)) {
    const yesterday = shiftDate(todayIso, -1);
    if (!dateSet.has(yesterday)) return 0;
    cursor = yesterday;
  }

  let streak = 0;
  while (dateSet.has(cursor)) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

export const dashboardService = {
  /**
   * GET /api/dashboard/summary?range=7|14|30
   */
  async getSummary(userId, rangeDays = 14) {
    const cfg = getEngineConfig();
    const todayIso = toDateString(new Date());
    const chartFromIso = shiftDate(todayIso, -(rangeDays - 1));
    const window28FromIso = shiftDate(todayIso, -(cfg.windowDays - 1));

    const [
      totalCheckins,
      recentCheckins,
      lifestyles,
      latestInsight,
      activeWarning,
      activePlan,
    ] = await Promise.all([
      prisma.dailyCheckin.count({ where: { userId } }),
      prisma.dailyCheckin.findMany({
        where: {
          userId,
          checkinDate: {
            gte: toUtcDate(
              chartFromIso < window28FromIso ? chartFromIso : window28FromIso
            ),
            lte: toUtcDate(todayIso),
          },
        },
        orderBy: { checkinDate: "asc" },
      }),
      prisma.lifestyleLog.findMany({
        where: {
          userId,
          logDate: {
            gte: toUtcDate(chartFromIso),
            lte: toUtcDate(todayIso),
          },
        },
        orderBy: { logDate: "asc" },
      }),
      prisma.wellbeingInsight.findFirst({
        where: { userId },
        orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
      }),
      prisma.earlyWarning.findFirst({
        where: { userId, status: "active" },
        orderBy: { createdAt: "desc" },
      }),
      prisma.recoveryPlan.findFirst({
        where: {
          userId,
          status: { in: ["selected", "in_progress"] },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const allDatesDesc = recentCheckins
      .map((c) => toDateString(c.checkinDate))
      .sort((a, b) => b.localeCompare(a));

    const window28Count = recentCheckins.filter(
      (c) => toDateString(c.checkinDate) >= window28FromIso
    ).length;

    const chartCheckins = recentCheckins.filter(
      (c) => toDateString(c.checkinDate) >= chartFromIso
    );

    const moodChart = chartCheckins.map((c) => ({
      date: toDateString(c.checkinDate),
      value: c.moodScore,
    }));

    const energyStressChart = chartCheckins.map((c) => ({
      date: toDateString(c.checkinDate),
      energy: c.energyScore,
      stress: c.stressScore,
    }));

    const sleepChart = lifestyles
      .map((l) => ({
        date: toDateString(l.logDate),
        hours: toNumber(l.sleepHours),
      }))
      .filter((p) => p.hours !== null);

    return {
      streak: computeStreak(allDatesDesc, todayIso),
      baseline_status: resolveCoverageStatus(
        window28Count,
        cfg.minSample,
        cfg.activeSample
      ),
      consistency: {
        recorded_days: window28Count,
        required_for_active: cfg.activeSample,
      },
      charts: {
        mood: moodChart,
        energy_stress: energyStressChart,
        sleep: sleepChart,
      },
      latest_insight: latestInsight ? formatInsightSummary(latestInsight) : null,
      active_warning: activeWarning ? formatWarning(activeWarning) : null,
      active_plan: activePlan ? formatRecoveryPlan(activePlan) : null,
      empty_state: totalCheckins < 2,
    };
  },
};
