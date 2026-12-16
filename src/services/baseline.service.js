// ============================================================================
// Mindive — Baseline Service
// Owner: B · Rujukan: PRD FR-6 · openapi.yml (/baselines, /baselines/recompute)
// ============================================================================

import {
  computeBaselines,
  getEngineConfig,
  resolveCoverageStatus,
} from "../engine/baseline.js";
import { prisma } from "../lib/prisma.js";
import { toDateString, toNumber, toRequiredNumber } from "../lib/serialize.js";

function toUtcDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function formatBaseline(row) {
  return {
    metric: row.metric,
    window_days: row.windowDays,
    sample_size: row.sampleSize,
    center_value: toRequiredNumber(row.centerValue, "center_value"),
    mad: toRequiredNumber(row.mad, "mad"),
    band_lower: toRequiredNumber(row.bandLower, "band_lower"),
    band_upper: toRequiredNumber(row.bandUpper, "band_upper"),
    status: row.status,
    computed_at: row.computedAt.toISOString(),
  };
}

export const baselineService = {
  /**
   * GET /api/baselines — Ambil baseline terbaru per metrik beserta status kecukupan data.
   */
  async getLatestBaselines(userId) {
    const cfg = getEngineConfig();
    const now = new Date();
    const start = new Date(now.getTime());
    start.setUTCDate(start.getUTCDate() - (cfg.windowDays - 1));

    const [sampleSize, allBaselines] = await Promise.all([
      prisma.dailyCheckin.count({
        where: {
          userId,
          checkinDate: {
            gte: toUtcDate(toDateString(start)),
            lte: toUtcDate(toDateString(now)),
          },
        },
      }),
      prisma.personalBaseline.findMany({
        where: { userId },
        orderBy: { computedAt: "desc" },
      }),
    ]);

    const latestByMetric = new Map();
    for (const row of allBaselines) {
      if (!latestByMetric.has(row.metric)) {
        latestByMetric.set(row.metric, formatBaseline(row));
      }
    }

    const coverageStatus = resolveCoverageStatus(
      sampleSize,
      cfg.minSample,
      cfg.activeSample
    );

    return {
      coverage: {
        sample_size: sampleSize,
        required_for_active: cfg.activeSample,
        status: coverageStatus,
      },
      items: [...latestByMetric.values()],
    };
  },

  /**
   * POST /api/baselines/recompute — Hitung ulang baseline personal dan simpan baris histori baru (AC-6.3).
   */
  async recomputeBaselines(userId) {
    const cfg = getEngineConfig();
    const now = new Date();
    const start = new Date(now.getTime());
    start.setUTCDate(start.getUTCDate() - (cfg.windowDays - 1));

    const [checkins, lifestyles] = await Promise.all([
      prisma.dailyCheckin.findMany({
        where: {
          userId,
          checkinDate: {
            gte: toUtcDate(toDateString(start)),
            lte: toUtcDate(toDateString(now)),
          },
        },
        orderBy: { checkinDate: "asc" },
      }),
      prisma.lifestyleLog.findMany({
        where: {
          userId,
          logDate: {
            gte: toUtcDate(toDateString(start)),
            lte: toUtcDate(toDateString(now)),
          },
        },
      }),
    ]);

    const lifeByDate = new Map(lifestyles.map((l) => [toDateString(l.logDate), l]));
    const records = checkins.map((c) => {
      const dateKey = toDateString(c.checkinDate);
      const life = lifeByDate.get(dateKey);
      return {
        checkinDate: dateKey,
        moodScore: c.moodScore,
        energyScore: c.energyScore,
        stressScore: c.stressScore,
        sleepHours: life ? toNumber(life.sleepHours) : null,
      };
    });

    const evalRes = computeBaselines(records, {
      windowDays: cfg.windowDays,
      minSample: cfg.minSample,
      activeSample: cfg.activeSample,
    });

    const createdRows = [];
    for (const b of evalRes.baselines) {
      const created = await prisma.personalBaseline.create({
        data: {
          userId,
          metric: b.metric,
          windowDays: b.windowDays,
          sampleSize: b.sampleSize,
          centerValue: b.centerValue,
          mad: b.mad,
          bandLower: b.bandLower,
          bandUpper: b.bandUpper,
          status: b.status,
        },
      });
      createdRows.push(formatBaseline(created));
    }

    return {
      coverage: {
        sample_size: evalRes.sampleSize,
        required_for_active: cfg.activeSample,
        status: evalRes.coverageStatus,
      },
      items: createdRows,
    };
  },
};
