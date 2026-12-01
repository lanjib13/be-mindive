// ============================================================================
// Mindive — Statistical Utilities for Wellbeing Engine
// Owner: B
// Rujukan: PRD-Mindive.md §9.3 (median, MAD), §9.4 (Spearman), BACKEND-SPLIT.md §3
// ============================================================================

/**
 * Membulatkan angka ke jumlah desimal tertentu untuk menghindari floating-point drift.
 * @param {number} value
 * @param {number} [decimals=2]
 * @returns {number}
 */
export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Menghitung rata-rata aritmetika. Mengembalikan null jika array kosong.
 * @param {number[]} values
 * @returns {number | null}
 */
export function mean(values) {
  if (!values || values.length === 0) return null;
  let sum = 0;
  for (const v of values) {
    sum += v;
  }
  return sum / values.length;
}

/**
 * Menghitung median dari kumpulan angka (tidak memutasi array input).
 * Mengembalikan null jika array kosong.
 * @param {number[]} values
 * @returns {number | null}
 */
export function median(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Menghitung Median Absolute Deviation (MAD):
 *   MAD = median(|x_i - median(x)|)
 * Dipakai pada PRD §9.3 (R-03) untuk membentuk personal band yang tahan outlier.
 * @param {number[]} values
 * @returns {number | null}
 */
export function mad(values) {
  const med = median(values);
  if (med === null) return null;
  const deviations = values.map((v) => Math.abs(v - med));
  return median(deviations);
}

/**
 * Menghitung kuantil dengan interpolasi linear (metode R-7).
 * `p` berada dalam rentang [0, 1].
 * @param {number[]} values
 * @param {number} p
 * @returns {number | null}
 */
export function quantile(values, p) {
  if (!values || values.length === 0) return null;
  if (p < 0 || p > 1) {
    throw new RangeError(`Quantile p must be in [0, 1], received ${p}`);
  }
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];

  const index = p * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];

  const weight = index - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

/**
 * Menghitung Interquartile Range (IQR = Q3 - Q1).
 * @param {number[]} values
 * @returns {number | null}
 */
export function iqr(values) {
  const q1 = quantile(values, 0.25);
  const q3 = quantile(values, 0.75);
  if (q1 === null || q3 === null) return null;
  return q3 - q1;
}

/**
 * Mengubah deret nilai menjadi average ranks (menangani nilai kembar / ties).
 * Rank dimulai dari 1.
 * @param {number[]} values
 * @returns {number[]}
 */
export function averageRanks(values) {
  const indexed = values.map((value, idx) => ({ value, idx }));
  indexed.sort((a, b) => a.value - b.value);

  const ranks = new Array(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].value === indexed[i].value) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].idx] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

/**
 * Menghitung koefisien korelasi Spearman (rho) antara dua deret sama panjang.
 * Memakai korelasi Pearson pada average ranks agar akurat saat ada ties.
 * @param {number[]} x
 * @param {number[]} y
 * @param {number} [minSample=2]
 * @returns {number | null}
 */
export function spearmanCorrelation(x, y, minSample = 2) {
  if (!x || !y || x.length !== y.length || x.length < minSample) {
    return null;
  }

  const rx = averageRanks(x);
  const ry = averageRanks(y);
  const n = x.length;

  const meanRx = rx.reduce((acc, v) => acc + v, 0) / n;
  const meanRy = ry.reduce((acc, v) => acc + v, 0) / n;

  let numerator = 0;
  let denomX = 0;
  let denomY = 0;

  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanRx;
    const dy = ry[i] - meanRy;
    numerator += dx * dy;
    denomX += dx * dx;
    denomY += dy * dy;
  }

  const denominator = Math.sqrt(denomX * denomY);
  if (denominator === 0) {
    return null;
  }

  const rho = numerator / denominator;
  return Math.max(-1, Math.min(1, rho));
}

/**
 * Menghitung kemiringan regresi linear sederhana (OLS slope) terhadap indeks 0..n-1.
 * Dipakai untuk mendeteksi `recovery_trend` (PRD FR-5).
 * @param {number[]} values
 * @returns {number | null}
 */
export function linearSlope(values) {
  if (!values || values.length < 2) return null;
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = mean(values);

  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    numerator += dx * (values[i] - meanY);
    denominator += dx * dx;
  }

  if (denominator === 0) return null;
  return numerator / denominator;
}
