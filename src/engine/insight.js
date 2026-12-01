// ============================================================================
// Mindive — Personal Pattern Intelligence Engine (R-04..R-05, FR-5)
// Owner: B · Rujukan: PRD-Mindive.md §9.4 & FR-5 (AC-5.1..AC-5.5)
//
// ATURAN BAHASA (AC-5.3):
// Bahasa observasional; DILARANG memakai kata kausal ("menyebabkan", "disebabkan",
// "akibat dari", "karena") atau label diagnosis ("burnout", "depresi", "gangguan").
// ============================================================================

import {
  linearSlope,
  mean,
  median,
  roundTo,
  spearmanCorrelation,
} from "../lib/stats.js";
import { getEngineConfig } from "./baseline.js";

const CATEGORY_LABELS_ID = {
  work: "kerja",
  study: "belajar",
  exercise: "olahraga",
  social: "sosial",
  rest: "istirahat",
  homework: "pekerjaan rumah",
  other: "aktivitas lain",
};

/**
 * Deteksi 5 jenis insight v1.0 dari catatan window 28 hari.
 *
 * @param {Array<{
 *   checkinDate: string,
 *   moodScore: number,
 *   energyScore: number,
 *   stressScore: number,
 *   sleepHours?: number | null,
 *   activities?: Array<{ category: string, intensity: number, durationMinutes?: number | null }>
 * }>} records
 * @param {Array<{ metric: string, centerValue: number, bandLower: number, bandUpper: number }>} baselines
 * @param {{ minSample?: number }} [opts]
 */
export function detectInsights(records, baselines, opts = {}) {
  const minSample = opts.minSample ?? getEngineConfig().minSample;

  // AC-5.2: Jika n < 7, tidak boleh membuat insight
  if (!records || records.length < minSample) {
    return [];
  }

  const sorted = [...records].sort((a, b) =>
    a.checkinDate.localeCompare(b.checkinDate)
  );
  const periodStart = sorted[0].checkinDate;
  const periodEnd = sorted[sorted.length - 1].checkinDate;
  const sampleSize = sorted.length;

  const baselineByMetric = new Map(baselines.map((b) => [b.metric, b]));
  const insights = [];

  // 1. mood_energy_link (R-04): Spearman mood <-> energy |r| >= 0.5, n >= 7
  const moods = sorted.map((r) => r.moodScore);
  const energies = sorted.map((r) => r.energyScore);
  const rMoodEnergy = spearmanCorrelation(moods, energies, minSample);
  if (rMoodEnergy !== null && Math.abs(rMoodEnergy) >= 0.5) {
    const rRounded = roundTo(rMoodEnergy, 2);
    const sameDir = rMoodEnergy > 0;
    const summary = sameDir
      ? `Dalam ${sampleSize} catatan terakhir (${periodStart} s.d. ${periodEnd}), mood dan energi Anda cenderung bergerak searah.`
      : `Dalam ${sampleSize} catatan terakhir (${periodStart} s.d. ${periodEnd}), mood dan energi Anda tercatat bergerak berlawanan arah.`;
    insights.push({
      insightType: "mood_energy_link",
      severity: "info",
      periodStart,
      periodEnd,
      sampleSize,
      direction: sameDir ? "above" : "below",
      days: sampleSize,
      evidence: {
        spearman_r: rRounded,
        pair: "mood_energy",
        sample_size: sampleSize,
        period_start: periodStart,
        period_end: periodEnd,
      },
      fallbackSummary: summary,
      fallbackExplanation: `${summary} Koefisien keterkaitan peringkat (Spearman r = ${rRounded}) menunjukkan kecenderungan bergerak bersama pada data pribadi Anda, bukan hubungan sebab-akibat.`,
    });
  }

  // 2. stress_sleep_link (R-04): Spearman stress <-> sleep_hours |r| >= 0.5, n >= 7
  const sleepPaired = sorted.filter(
    (r) => typeof r.sleepHours === "number" && !Number.isNaN(r.sleepHours)
  );
  if (sleepPaired.length >= minSample) {
    const rStressSleep = spearmanCorrelation(
      sleepPaired.map((r) => r.stressScore),
      sleepPaired.map((r) => r.sleepHours),
      minSample
    );
    if (rStressSleep !== null && Math.abs(rStressSleep) >= 0.5) {
      const rRounded = roundTo(rStressSleep, 2);
      const inverse = rStressSleep < 0;
      const summary = inverse
        ? `Pada ${sleepPaired.length} catatan (${periodStart} s.d. ${periodEnd}), hari dengan tidur lebih singkat cenderung beriringan dengan skor stres lebih tinggi.`
        : `Pada ${sleepPaired.length} catatan (${periodStart} s.d. ${periodEnd}), durasi tidur dan skor stres Anda menunjukkan kecenderungan bergerak bersama.`;
      insights.push({
        insightType: "stress_sleep_link",
        severity: inverse ? "watch" : "info",
        periodStart,
        periodEnd,
        sampleSize: sleepPaired.length,
        direction: inverse ? "below" : "above",
        days: sleepPaired.length,
        evidence: {
          spearman_r: rRounded,
          pair: "stress_sleep",
          sample_size: sleepPaired.length,
          period_start: periodStart,
          period_end: periodEnd,
        },
        fallbackSummary: summary,
        fallbackExplanation: `${summary} Nilai keterkaitan peringkat (Spearman r = ${rRounded}) mencerminkan pola pergerakan bersama dalam catatan Anda.`,
      });
    }
  }

  // 3. activity_load_pattern (R-05): aktivitas intensitas 3 dengan energy <= baseline - 0.5 pada >= 3 hari
  const energyBaseline = baselineByMetric.get("energy");
  if (energyBaseline) {
    const byCategory = new Map();
    for (const r of sorted) {
      const intenseCats = new Set(
        (r.activities ?? [])
          .filter((a) => a.intensity === 3)
          .map((a) => a.category)
      );
      for (const cat of intenseCats) {
        if (!byCategory.has(cat)) byCategory.set(cat, []);
        byCategory.get(cat).push({ date: r.checkinDate, energy: r.energyScore });
      }
    }

    let strongest = null;
    for (const [category, days] of byCategory.entries()) {
      const lowEnergyDays = days.filter(
        (d) => d.energy - energyBaseline.centerValue <= -0.5
      );
      const avgEnergy = mean(days.map((d) => d.energy));
      if (
        days.length >= 3 &&
        lowEnergyDays.length >= 3 &&
        avgEnergy !== null &&
        avgEnergy - energyBaseline.centerValue <= -0.5
      ) {
        const diff = roundTo(avgEnergy - energyBaseline.centerValue, 2);
        if (!strongest || diff < strongest.diff) {
          strongest = {
            category,
            daysCount: lowEnergyDays.length,
            totalHighDays: days.length,
            avgEnergy: roundTo(avgEnergy, 2),
            diff,
          };
        }
      }
    }

    if (strongest) {
      const catLabel = CATEGORY_LABELS_ID[strongest.category] ?? strongest.category;
      const summary = `Pada ${strongest.daysCount} hari dengan aktivitas ${catLabel} intensitas tinggi (${periodStart} s.d. ${periodEnd}), energi tercatat di bawah kebiasaan Anda.`;
      insights.push({
        insightType: "activity_load_pattern",
        severity: "watch",
        periodStart,
        periodEnd,
        sampleSize,
        direction: "below",
        days: strongest.daysCount,
        evidence: {
          category: strongest.category,
          high_intensity_days: strongest.totalHighDays,
          low_energy_days: strongest.daysCount,
          avg_energy: strongest.avgEnergy,
          baseline_energy: energyBaseline.centerValue,
          energy_delta: strongest.diff,
          sample_size: sampleSize,
        },
        fallbackSummary: summary,
        fallbackExplanation: `${summary} Rata-rata energi pada hari-hari tersebut adalah ${strongest.avgEnergy} dibanding pola dasar Anda sebesar ${energyBaseline.centerValue} dari ${sampleSize} catatan.`,
      });
    }
  }

  // 4. rest_deficit_pattern: sleep_hours < 6.5 pada >= 40% sampel
  if (sleepPaired.length >= minSample) {
    const thresholdHours = 6.5;
    const deficitDays = sleepPaired.filter(
      (r) => r.sleepHours < thresholdHours
    ).length;
    const ratio = deficitDays / sleepPaired.length;

    if (ratio >= 0.4) {
      const medianSleep = roundTo(
        median(sleepPaired.map((r) => r.sleepHours)) ?? 0,
        1
      );
      const summary = `Sebanyak ${deficitDays} dari ${sleepPaired.length} catatan (${periodStart} s.d. ${periodEnd}) menunjukkan durasi tidur di bawah 6,5 jam.`;
      insights.push({
        insightType: "rest_deficit_pattern",
        severity: ratio >= 0.6 ? "alert" : "watch",
        periodStart,
        periodEnd,
        sampleSize: sleepPaired.length,
        direction: "below",
        days: deficitDays,
        evidence: {
          days_below_threshold: deficitDays,
          threshold_hours: thresholdHours,
          ratio: roundTo(ratio, 2),
          median_sleep: medianSleep,
          sample_size: sleepPaired.length,
        },
        fallbackSummary: summary,
        fallbackExplanation: `${summary} Median durasi tidur Anda pada rentang ini adalah ${medianSleep} jam. Anda dapat mencoba langkah istirahat ringan yang paling sesuai dengan rutinitas Anda.`,
      });
    }
  }

  // 5. recovery_trend: tren 14 hari naik/turun konsisten (linearSlope pada energi)
  const recent14 = sorted.slice(-14);
  if (recent14.length >= minSample) {
    const slope = linearSlope(recent14.map((r) => r.energyScore));
    if (slope !== null && Math.abs(slope) >= 0.08) {
      const slopeRounded = roundTo(slope, 3);
      const rising = slope > 0;
      const pStart = recent14[0].checkinDate;
      const pEnd = recent14[recent14.length - 1].checkinDate;
      const summary = rising
        ? `Energi Anda cenderung meningkat dalam ${recent14.length} catatan terakhir (${pStart} s.d. ${pEnd}).`
        : `Energi Anda tercatat cenderung menurun dalam ${recent14.length} catatan terakhir (${pStart} s.d. ${pEnd}).`;

      insights.push({
        insightType: "recovery_trend",
        severity: rising ? "info" : "watch",
        periodStart: pStart,
        periodEnd: pEnd,
        sampleSize: recent14.length,
        direction: rising ? "above" : "below",
        days: recent14.length,
        evidence: {
          metric: "energy",
          slope: slopeRounded,
          trend: rising ? "upward" : "downward",
          sample_size: recent14.length,
          period_start: pStart,
          period_end: pEnd,
        },
        fallbackSummary: summary,
        fallbackExplanation: `${summary} Arah kecenderungan ini dihitung dari ${recent14.length} catatan terbaru untuk membantu Anda memantau ritme pemulihan.`,
      });
    }
  }

  return insights;
}
