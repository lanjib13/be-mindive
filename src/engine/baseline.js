// ============================================================================
// Mindive — Personal Baseline Engine (R-01..R-03)
// Owner: B · Rujukan: PRD-Mindive.md §9.2, §9.3, FR-6
// ============================================================================

import { mad, median, roundTo } from "../lib/stats.js";

const METRIC_CONFIG = {
  mood: {
    extract: (r) => r.moodScore,
    min: 0,
    max: 5,
    minWidth: 1.0,
  },
  energy: {
    extract: (r) => r.energyScore,
    min: 0,
    max: 5,
    minWidth: 1.0,
  },
  stress: {
    extract: (r) => r.stressScore,
    min: 0,
    max: 5,
    minWidth: 1.0,
  },
  sleep_hours: {
    extract: (r) => r.sleepHours,
    min: 0,
    max: 12,
    minWidth: 1.0,
  },
};

export function getEngineConfig() {
  return {
    minSample: Number(process.env.ENGINE_MIN_SAMPLE || 7),
    activeSample: Number(process.env.ENGINE_ACTIVE_SAMPLE || 7),
    windowDays: Number(process.env.ENGINE_WINDOW_DAYS || 28),
    warningCooldownDays: Number(process.env.WARNING_COOLDOWN_DAYS || 7),
  };
}

/**
 * Hitung status kecukupan data sesuai PRD §9.2 (dikonfigurasi via activeSample, default 7):
 * - n < minSample (default 7)     => 'insufficient_data'
 * - minSample <= n < activeSample => 'provisional'
 * - n >= activeSample             => 'active'
 *
 * @param {number} sampleSize
 * @param {number} [minSample=7]
 * @param {number} [activeSample]
 * @returns {'insufficient_data' | 'provisional' | 'active'}
 */
export function resolveCoverageStatus(
  sampleSize,
  minSample = 7,
  activeSample = getEngineConfig().activeSample
) {
  if (sampleSize < minSample) return "insufficient_data";
  if (sampleSize < activeSample) return "provisional";
  return "active";
}

/**
 * Hitung baseline personal untuk satu metrik (R-02 & R-03).
 *
 * @param {'mood' | 'energy' | 'stress' | 'sleep_hours'} metric
 * @param {number[]} values
 * @param {{ windowDays?: number, minSample?: number, activeSample?: number }} [opts]
 */
export function computeMetricBaseline(metric, values, opts = {}) {
  const cfg = METRIC_CONFIG[metric];
  if (!cfg) {
    throw new Error(`Unknown metric: ${metric}`);
  }

  const defaults = getEngineConfig();
  const windowDays = opts.windowDays ?? defaults.windowDays;
  const minSample = opts.minSample ?? defaults.minSample;
  const activeSample = opts.activeSample ?? defaults.activeSample;

  const cleanValues = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  const status = resolveCoverageStatus(cleanValues.length, minSample, activeSample);
  if (status === "insufficient_data") {
    return null;
  }

  const center = median(cleanValues);
  const spread = mad(cleanValues);
  if (center === null || spread === null) {
    return null;
  }

  const rawLower = center - 1.5 * spread;
  const rawUpper = center + 1.5 * spread;

  const halfMin = cfg.minWidth / 2;
  let bandLower = Math.min(rawLower, center - halfMin);
  let bandUpper = Math.max(rawUpper, center + halfMin);

  bandLower = Math.max(cfg.min, bandLower);
  bandUpper = Math.min(cfg.max, bandUpper);

  // Jaga invariant DB: band_upper > band_lower
  if (bandUpper <= bandLower) {
    bandUpper = Math.min(cfg.max, bandLower + 0.5);
  }

  return {
    metric,
    windowDays,
    sampleSize: cleanValues.length,
    centerValue: roundTo(center, 2),
    mad: roundTo(spread, 2),
    bandLower: roundTo(bandLower, 2),
    bandUpper: roundTo(bandUpper, 2),
    status,
    highVariability: spread > 1.5,
  };
}

/**
 * Hitung seluruh baseline personal dari catatan check-in dalam window 28 hari (R-01..R-03).
 *
 * @param {Array<{
 *   checkinDate: string,
 *   moodScore: number,
 *   energyScore: number,
 *   stressScore: number,
 *   sleepHours?: number | null
 * }>} records
 * @param {{ windowDays?: number, minSample?: number, activeSample?: number }} [opts]
 */
export function computeBaselines(records, opts = {}) {
  const defaults = getEngineConfig();
  const windowDays = opts.windowDays ?? defaults.windowDays;
  const minSample = opts.minSample ?? defaults.minSample;
  const activeSample = opts.activeSample ?? defaults.activeSample;

  const sampleSize = records.length;
  const coverageStatus = resolveCoverageStatus(sampleSize, minSample, activeSample);

  if (coverageStatus === "insufficient_data") {
    return {
      coverageStatus,
      sampleSize,
      baselines: [],
    };
  }

  const baselines = [];
  for (const metric of Object.keys(METRIC_CONFIG)) {
    const extractor = METRIC_CONFIG[metric].extract;
    const values = records
      .map(extractor)
      .filter((v) => v !== null && v !== undefined);

    const computed = computeMetricBaseline(metric, values, {
      windowDays,
      minSample,
      activeSample,
    });
    if (computed) {
      baselines.push(computed);
    }
  }

  return {
    coverageStatus,
    sampleSize,
    baselines,
  };
}
