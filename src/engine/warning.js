// ============================================================================
// Mindora — Early Warning Engine (R-06..R-08)
// Owner: B · Target: D4 (4 Des 2026)
// Rujukan: PRD-Mindora.md §9.5 & FR-7
// ============================================================================

import { mean, roundTo } from "../lib/stats.js";
import { getEngineConfig } from "./baseline.js";

const METRIC_LABELS_ID = {
  mood: "mood",
  energy: "energi",
  stress: "stres",
  sleep_hours: "durasi tidur",
};

const METRIC_EXTRACTORS = {
  mood: (r) => r.moodScore,
  energy: (r) => r.energyScore,
  stress: (r) => r.stressScore,
  sleep_hours: (r) => r.sleepHours,
};

/**
 * Arah deviasi yang memicu early warning per metrik (PRD §9.1 polaritas).
 * - mood, energy, sleep_hours: makin rendah makin perlu perhatian ('below')
 * - stress: polaritas terbalik, makin tinggi makin perlu perhatian ('above')
 */
const ADVERSE_DIRECTION = {
  mood: "below",
  energy: "below",
  stress: "above",
  sleep_hours: "below",
};

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function formatNumId(num) {
  return Number(num)
    .toFixed(2)
    .replace(/\.00$/, "")
    .replace(/(\.\d)0$/, "$1")
    .replace(".", ",");
}

function formatPeriodId(startDate, endDate) {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const startMonth = MONTHS_ID[sm - 1] ?? "";
  const endMonth = MONTHS_ID[em - 1] ?? "";

  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${endMonth} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${startMonth}–${ed} ${endMonth} ${ey}`;
  }
  return `${sd} ${startMonth} ${sy}–${ed} ${endMonth} ${ey}`;
}

function shiftDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function daysBetween(olderIso, newerIso) {
  const a = new Date(`${olderIso}T00:00:00Z`).getTime();
  const b = new Date(`${newerIso}T00:00:00Z`).getTime();
  return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

/**
 * Evaluasi aturan Early Warning R-06..R-08.
 *
 * @param {Array<{
 *   checkinDate: string,
 *   moodScore: number,
 *   energyScore: number,
 *   stressScore: number,
 *   sleepHours?: number | null
 * }>} records - Catatan check-in (urutan bebas, akan diurutkan menaik per tanggal)
 * @param {Array<{
 *   metric: 'mood' | 'energy' | 'stress' | 'sleep_hours',
 *   centerValue: number,
 *   mad: number,
 *   bandLower: number,
 *   bandUpper: number,
 *   status: 'provisional' | 'active'
 * }>} baselines
 * @param {{
 *   nowDate?: string,
 *   existingWarnings?: Array<{ metric: string, severity: string, status: string, createdAt: Date | string }>,
 *   cooldownDays?: number,
 *   force?: boolean
 * }} [opts]
 * @returns {{ warnings: Object[], resolvedMetrics: string[], insufficientRecentData: boolean }}
 */
export function evaluateWarnings(records, baselines, opts = {}) {
  const cooldownDays =
    opts.cooldownDays ?? getEngineConfig().warningCooldownDays;
  const force = Boolean(opts.force);
  const existingWarnings = opts.existingWarnings ?? [];

  if (!records || records.length === 0 || !baselines || baselines.length === 0) {
    return { warnings: [], resolvedMetrics: [], insufficientRecentData: true };
  }

  const sorted = [...records].sort((a, b) =>
    a.checkinDate.localeCompare(b.checkinDate)
  );
  const referenceDate = opts.nowDate ?? sorted[sorted.length - 1].checkinDate;
  const windowMinDate = shiftDate(referenceDate, -6); // 7 hari termasuk hari referensi

  // R-06: ambil maksimal 5 check-in terakhir dalam 7 hari terakhir
  const inLast7Days = sorted.filter(
    (r) => r.checkinDate >= windowMinDate && r.checkinDate <= referenceDate
  );

  // R-07 & AC-7.3: minimal 3 check-in dalam 7 hari terakhir
  if (inLast7Days.length < 3) {
    return { warnings: [], resolvedMetrics: [], insufficientRecentData: true };
  }

  const recent5 = inLast7Days.slice(-5);
  const warnings = [];
  const resolvedMetrics = [];

  for (const baseline of baselines) {
    // R-07 & AC-7.2: hanya dievaluasi bila baseline berstatus 'active'
    if (baseline.status !== "active") {
      continue;
    }

    const extract = METRIC_EXTRACTORS[baseline.metric];
    if (!extract) continue;

    const points = recent5
      .map((r) => ({ date: r.checkinDate, value: extract(r) }))
      .filter((p) => typeof p.value === "number" && !Number.isNaN(p.value));

    if (points.length < 3) continue;

    // Auto-resolve (FR-7): bila 3 check-in terbaru kembali dalam band
    const latest3 = points.slice(-3);
    const allLatest3InBand = latest3.every(
      (p) => p.value >= baseline.bandLower && p.value <= baseline.bandUpper
    );
    if (allLatest3InBand) {
      resolvedMetrics.push(baseline.metric);
      continue;
    }

    const targetDir = ADVERSE_DIRECTION[baseline.metric];
    const deviated = points.filter((p) =>
      targetDir === "below"
        ? p.value < baseline.bandLower
        : p.value > baseline.bandUpper
    );

    const uniqueDates = new Set(deviated.map((p) => p.date));
    // R-07: >= 3 dari 5 check-in terakhir di luar band searah, >= 3 tanggal berbeda
    if (deviated.length < 3 || uniqueDates.size < 3) {
      continue;
    }

    // R-08: tentukan severity
    const avgDeviationFromCenter =
      mean(deviated.map((p) => Math.abs(p.value - baseline.centerValue))) ?? 0;

    let severity = "watch";
    if (
      deviated.length >= 4 ||
      (deviated.length >= 3 &&
        baseline.mad > 0 &&
        avgDeviationFromCenter >= 2 * baseline.mad)
    ) {
      severity = "alert";
    }

    // R-08: MAD > 1.5 menurunkan sensitivitas satu tingkat
    let highVariabilityDowngraded = false;
    if (baseline.mad > 1.5) {
      highVariabilityDowngraded = true;
      if (severity === "alert") {
        severity = "watch";
      } else {
        // watch turun satu tingkat => tidak menghasilkan warning
        continue;
      }
    }

    // Cooldown 7 hari per metrik kecuali severity naik (watch -> alert) atau force=true
    if (!force) {
      const recentSameMetric = existingWarnings.find((w) => {
        if (w.metric !== baseline.metric) return false;
        const createdIso =
          w.createdAt instanceof Date
            ? w.createdAt.toISOString().slice(0, 10)
            : String(w.createdAt).slice(0, 10);
        const ageDays = daysBetween(createdIso, referenceDate);
        return ageDays >= 0 && ageDays < cooldownDays;
      });

      if (recentSameMetric) {
        const isEscalation =
          recentSameMetric.severity === "watch" && severity === "alert";
        if (!isEscalation) {
          continue;
        }
      }
    }

    const windowStart = points[0].date;
    const windowEnd = points[points.length - 1].date;
    const currentValue = roundTo(points[points.length - 1].value, 2);

    const dirPhrase =
      targetDir === "below"
        ? "di bawah rentang normal Anda"
        : "di atas rentang normal Anda";
    const metricLabel = METRIC_LABELS_ID[baseline.metric] ?? baseline.metric;
    const periodLabel = formatPeriodId(windowStart, windowEnd);

    const evidenceText = `${deviated.length} dari ${points.length} catatan terakhir menunjukkan ${metricLabel} ${dirPhrase} (${formatNumId(
      baseline.bandLower
    )}–${formatNumId(baseline.bandUpper)}); periode ${periodLabel}.`;

    warnings.push({
      metric: baseline.metric,
      severity,
      windowStart,
      windowEnd,
      consecutiveDays: deviated.length,
      baselineValue: baseline.centerValue,
      bandLower: baseline.bandLower,
      bandUpper: baseline.bandUpper,
      currentValue,
      direction: targetDir,
      evidenceText,
      evidence: {
        dates: deviated.map((p) => p.date),
        values: deviated.map((p) => p.value),
        all_recent_dates: points.map((p) => p.date),
        all_recent_values: points.map((p) => p.value),
        direction: targetDir,
        sample_count: points.length,
        deviated_count: deviated.length,
        avg_deviation: roundTo(avgDeviationFromCenter, 2),
        mad: baseline.mad,
        high_variability_downgraded: highVariabilityDowngraded,
        evidence_text: evidenceText,
      },
    });
  }

  return {
    warnings,
    resolvedMetrics,
    insufficientRecentData: false,
  };
}
