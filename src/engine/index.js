// ============================================================================
// Mindive — Wellbeing Engine Entry Point (runAnalysis)
// Owner: B (dipakai A saat integrasi AI Companion & POST /api/analysis/run)
// Rujukan: BACKEND-SPLIT.md §4.2, PRD-Mindive.md §9.7
//
// Urutan eksekusi (§9.7):
// 1. Validasi userId (wajib dari JWT)
// 2. Ambil data 28 hari (daily_checkins + activity_logs + lifestyle_logs)
// 3. Hitung & simpan append-only personal_baselines (R-01..R-03)
// 4. Evaluasi early_warnings (R-06..R-08) + auto-resolve jika pulih
// 5. Hitung insight (R-04..R-05)
// 6. Susun EnginePayload (tanpa PII) -> panggil explain() AI atau fallback template
// 7. Simpan idempoten wellbeing_insights per (user_id, insight_type, period_end)
// 8. Kembalikan EngineResult
// ============================================================================

import { prisma } from "../lib/prisma.js";
import { toDateString, toNumber, toRequiredNumber } from "../lib/serialize.js";
import { explain as defaultExplain } from "../services/gemini.service.js";
import { computeBaselines, getEngineConfig } from "./baseline.js";
import { detectInsights } from "./insight.js";
import { buildEnginePayload } from "./payload.js";
import {
  aggregateFeedbackByType,
  selectRecommendations,
} from "./personalization.js";
import { evaluateWarnings } from "./warning.js";

function toUtcDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function serializeInsightRow(row) {
  return {
    id: row.id,
    userId: row.userId,
    insightType: row.insightType,
    periodStart: toDateString(row.periodStart),
    periodEnd: toDateString(row.periodEnd),
    sampleSize: row.sampleSize,
    enginePayload: row.enginePayload,
    aiExplanation: row.aiExplanation,
    aiModel: row.aiModel,
    aiStatus: row.aiStatus,
    severity: row.severity,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeWarningRow(row) {
  const evidence = row.evidence ?? {};
  return {
    id: row.id,
    userId: row.userId,
    insightId: row.insightId,
    metric: row.metric,
    severity: row.severity,
    windowStart: toDateString(row.windowStart),
    windowEnd: toDateString(row.windowEnd),
    consecutiveDays: row.consecutiveDays,
    baselineValue: toRequiredNumber(row.baselineValue, "baselineValue"),
    bandLower: toRequiredNumber(row.bandLower, "bandLower"),
    bandUpper: toRequiredNumber(row.bandUpper, "bandUpper"),
    currentValue: toRequiredNumber(row.currentValue, "currentValue"),
    evidence,
    evidenceText:
      typeof evidence.evidence_text === "string" ? evidence.evidence_text : "",
    status: row.status,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Jalankan analisis kesejahteraan menyeluruh untuk satu userId (idempoten per hari).
 *
 * @param {import('../types/engine.js').EngineRunOptions & {
 *   explainer?: (req: import('../types/engine.js').ExplanationRequest) => Promise<import('../types/engine.js').ExplanationResult>
 * }} opts
 * @returns {Promise<import('../types/engine.js').EngineResult>}
 */
export async function runAnalysis(opts) {
  if (!opts || !opts.userId) {
    throw new Error("runAnalysis requires userId from authenticated JWT");
  }

  const { userId, force = false, explainer = defaultExplain } = opts;
  const now = opts.now ? new Date(opts.now) : new Date();
  const cfg = getEngineConfig();

  const windowEndStr = toDateString(now);
  const startDate = new Date(now.getTime());
  startDate.setUTCDate(startDate.getUTCDate() - (cfg.windowDays - 1));
  const windowStartStr = toDateString(startDate);

  // 2. Ambil riwayat 28 hari milik userId (WAJIB filter userId!)
  const [checkins, lifestyles, activities, feedbackRows] = await Promise.all([
    prisma.dailyCheckin.findMany({
      where: {
        userId,
        checkinDate: {
          gte: toUtcDate(windowStartStr),
          lte: toUtcDate(windowEndStr),
        },
      },
      orderBy: { checkinDate: "asc" },
    }),
    prisma.lifestyleLog.findMany({
      where: {
        userId,
        logDate: {
          gte: toUtcDate(windowStartStr),
          lte: toUtcDate(windowEndStr),
        },
      },
    }),
    prisma.activityLog.findMany({
      where: {
        userId,
        activityDate: {
          gte: toUtcDate(windowStartStr),
          lte: toUtcDate(windowEndStr),
        },
      },
    }),
    prisma.recoveryFeedback.findMany({
      where: { userId },
      include: {
        plan: {
          select: { recommendationType: true, completedAt: true },
        },
      },
    }),
  ]);

  const lifestyleByDate = new Map(
    lifestyles.map((l) => [toDateString(l.logDate), l])
  );
  const activitiesByDate = new Map();
  for (const a of activities) {
    const key = toDateString(a.activityDate);
    if (!activitiesByDate.has(key)) activitiesByDate.set(key, []);
    activitiesByDate.get(key).push({
      category: a.category,
      intensity: a.intensity,
      durationMinutes: a.durationMinutes,
    });
  }

  // Catatan: `note` sengaja TIDAK dimuat ke record engine agar tidak pernah bocor ke AI payload (AC-5.4)
  const records = checkins.map((c) => {
    const dateKey = toDateString(c.checkinDate);
    const life = lifestyleByDate.get(dateKey);
    return {
      id: c.id,
      checkinDate: dateKey,
      moodScore: c.moodScore,
      energyScore: c.energyScore,
      stressScore: c.stressScore,
      sleepHours: life ? toNumber(life.sleepHours) : null,
      sleepQuality: life?.sleepQuality ?? null,
      screenBeforeBedMinutes: life?.screenBeforeBedMinutes ?? null,
      activities: activitiesByDate.get(dateKey) ?? [],
    };
  });

  // 3. Hitung personal_baselines (R-01..R-03)
  const baselineEval = computeBaselines(records, {
    windowDays: cfg.windowDays,
    minSample: cfg.minSample,
    activeSample: cfg.activeSample,
  });

  if (baselineEval.coverageStatus === "insufficient_data") {
    return {
      status: "insufficient_data",
      baselineStatus: "insufficient_data",
      sampleSize: baselineEval.sampleSize,
      insights: [],
      warnings: [],
    };
  }

  // Simpan histori baseline baru (append-only, AC-6.3)
  if (baselineEval.baselines.length > 0) {
    await prisma.personalBaseline.createMany({
      data: baselineEval.baselines.map((b) => ({
        userId,
        metric: b.metric,
        windowDays: b.windowDays,
        sampleSize: b.sampleSize,
        centerValue: b.centerValue,
        mad: b.mad,
        bandLower: b.bandLower,
        bandUpper: b.bandUpper,
        status: b.status,
      })),
    });
  }

  // 4. Evaluasi early_warnings (R-06..R-08)
  const cooldownSince = new Date(now.getTime());
  cooldownSince.setUTCDate(cooldownSince.getUTCDate() - cfg.warningCooldownDays);

  const existingRecentWarnings = await prisma.earlyWarning.findMany({
    where: {
      userId,
      createdAt: { gte: cooldownSince },
    },
    orderBy: { createdAt: "desc" },
  });

  const warningEval = evaluateWarnings(records, baselineEval.baselines, {
    nowDate: windowEndStr,
    existingWarnings: existingRecentWarnings,
    cooldownDays: cfg.warningCooldownDays,
    force,
  });

  // Auto-resolve warning yang metriknya sudah kembali dalam band selama 3 check-in terakhir
  if (warningEval.resolvedMetrics.length > 0) {
    await prisma.earlyWarning.updateMany({
      where: {
        userId,
        metric: { in: warningEval.resolvedMetrics },
        status: { in: ["active", "acknowledged"] },
      },
      data: {
        status: "resolved",
        resolvedAt: now,
      },
    });
  }

  // 5. Deteksi insight pola personal (R-04..R-05)
  const insightCandidates = detectInsights(records, baselineEval.baselines, {
    minSample: cfg.minSample,
  });

  const feedbackByType = aggregateFeedbackByType(feedbackRows);

  // 6 & 7. Susun EnginePayload, panggil explainer AI secara paralel, lalu upsert idempoten
  const savedInsights = await Promise.all(
    insightCandidates.map(async (cand) => {
      const recSelection = selectRecommendations({
        triggerKey: cand.insightType,
        feedbackByType,
        limit: 3,
      });

      const payload = buildEnginePayload({
        periodStart: cand.periodStart,
        periodEnd: cand.periodEnd,
        sampleSize: cand.sampleSize,
        records,
        baselines: baselineEval.baselines,
        insights: [cand],
        warnings: warningEval.warnings,
        allowedRecommendations: recSelection.items.map(
          (r) => r.recommendationType
        ),
      });

      // Simpan evidence terstruktur + summary di dalam enginePayload agar UI selalu dapat menampilkan "Data dasar analisis" (AC-5.1)
      const enrichedPayload = {
        ...payload,
        evidence: cand.evidence,
        summary: cand.fallbackSummary,
      };

      let aiExplanation = cand.fallbackExplanation;
      let aiStatus = "fallback";
      let aiModel = null;

      if (typeof explainer === "function") {
        try {
          const res = await explainer({ payload, locale: "id-ID" });
          if (
            res &&
            res.status === "success" &&
            typeof res.text === "string" &&
            res.text.trim().length > 0
          ) {
            aiExplanation = res.text;
            aiStatus = "success";
            aiModel = res.model ?? null;
          } else {
            // Saat AI fallback, pertahankan cand.fallbackExplanation yang memuat periode & n (AC-5.1 & AC-5.5)
            aiStatus = "fallback";
            aiModel = res?.model ?? null;
          }
        } catch {
          // Kontrak §4.3: kegagalan AI tidak pernah menggagalkan analisis (AC-5.5)
          aiStatus = "fallback";
        }
      }

      const upserted = await prisma.wellbeingInsight.upsert({
        where: {
          userId_insightType_periodEnd: {
            userId,
            insightType: cand.insightType,
            periodEnd: toUtcDate(cand.periodEnd),
          },
        },
        update: {
          periodStart: toUtcDate(cand.periodStart),
          sampleSize: cand.sampleSize,
          enginePayload: enrichedPayload,
          aiExplanation,
          aiModel,
          aiStatus,
          severity: cand.severity,
        },
        create: {
          userId,
          insightType: cand.insightType,
          periodStart: toUtcDate(cand.periodStart),
          periodEnd: toUtcDate(cand.periodEnd),
          sampleSize: cand.sampleSize,
          enginePayload: enrichedPayload,
          aiExplanation,
          aiModel,
          aiStatus,
          severity: cand.severity,
        },
      });

      return serializeInsightRow(upserted);
    })
  );

  // Simpan atau perbarui warning secara idempoten (deduplikasi + eskalasi bersih)
  const primaryInsightId = savedInsights[0]?.id ?? null;
  const savedWarnings = [];
  for (const w of warningEval.warnings) {
    const existingOpen = await prisma.earlyWarning.findFirst({
      where: {
        userId,
        metric: w.metric,
        status: { in: ["active", "acknowledged"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingOpen && existingOpen.severity === w.severity) {
      const updated = await prisma.earlyWarning.update({
        where: { id: existingOpen.id },
        data: {
          insightId: primaryInsightId,
          windowStart: toUtcDate(w.windowStart),
          windowEnd: toUtcDate(w.windowEnd),
          consecutiveDays: w.consecutiveDays,
          baselineValue: w.baselineValue,
          bandLower: w.bandLower,
          bandUpper: w.bandUpper,
          currentValue: w.currentValue,
          evidence: w.evidence,
        },
      });
      savedWarnings.push(serializeWarningRow(updated));
      continue;
    }

    if (
      existingOpen &&
      existingOpen.severity === "watch" &&
      w.severity === "alert"
    ) {
      await prisma.earlyWarning.updateMany({
        where: {
          userId,
          metric: w.metric,
          status: { in: ["active", "acknowledged"] },
        },
        data: {
          status: "resolved",
          resolvedAt: now,
        },
      });
    }

    const created = await prisma.earlyWarning.create({
      data: {
        userId,
        insightId: primaryInsightId,
        metric: w.metric,
        severity: w.severity,
        windowStart: toUtcDate(w.windowStart),
        windowEnd: toUtcDate(w.windowEnd),
        consecutiveDays: w.consecutiveDays,
        baselineValue: w.baselineValue,
        bandLower: w.bandLower,
        bandUpper: w.bandUpper,
        currentValue: w.currentValue,
        evidence: w.evidence,
        status: "active",
      },
    });
    savedWarnings.push(serializeWarningRow(created));
  }

  return {
    status: "completed",
    baselineStatus: baselineEval.coverageStatus,
    sampleSize: baselineEval.sampleSize,
    insights: savedInsights,
    warnings: savedWarnings,
  };
}
