import { describe, expect, it } from "vitest";
import {
  averageRanks,
  iqr,
  linearSlope,
  mad,
  mean,
  median,
  quantile,
  roundTo,
  spearmanCorrelation,
} from "../src/lib/stats.js";

describe("lib/stats", () => {
  describe("median & mad", () => {
    it("mengembalikan null untuk array kosong", () => {
      expect(median([])).toBeNull();
      expect(mad([])).toBeNull();
      expect(mean([])).toBeNull();
      expect(iqr([])).toBeNull();
    });

    it("menghitung median untuk jumlah ganjil dan genap tanpa mutasi input", () => {
      const odd = [5, 1, 3];
      expect(median(odd)).toBe(3);
      expect(odd).toEqual([5, 1, 3]);

      const even = [4, 1, 2, 3];
      expect(median(even)).toBe(2.5);
    });

    it("menghitung MAD sesuai contoh demo PRD §9.3 (median=3, MAD=0.5)", () => {
      const sample = [2.5, 2.5, 3, 3.5, 3.5];
      expect(median(sample)).toBe(3);
      expect(mad(sample)).toBe(0.5);

      const center = median(sample);
      const spread = mad(sample);
      expect(roundTo(center - 1.5 * spread, 2)).toBe(2.25);
      expect(roundTo(center + 1.5 * spread, 2)).toBe(3.75);
    });

    it("tahan terhadap outlier ekstrem dibanding mean", () => {
      const sample = [3, 3, 3, 3, 3, 3, 100];
      expect(median(sample)).toBe(3);
      expect(mad(sample)).toBe(0);
    });
  });

  describe("quantile & iqr", () => {
    it("menghitung Q1, Q3, dan IQR dengan benar", () => {
      const values = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      expect(quantile(values, 0.25)).toBe(3);
      expect(quantile(values, 0.5)).toBe(5);
      expect(quantile(values, 0.75)).toBe(7);
      expect(iqr(values)).toBe(4);
    });

    it("melempar RangeError jika p di luar [0, 1]", () => {
      expect(() => quantile([1, 2, 3], -0.1)).toThrow(RangeError);
      expect(() => quantile([1, 2, 3], 1.1)).toThrow(RangeError);
    });
  });

  describe("spearmanCorrelation", () => {
    it("menghitung averageRanks untuk nilai dengan ties", () => {
      expect(averageRanks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    });

    it("menghasilkan +1 untuk hubungan monotonik naik sempurna", () => {
      const mood = [1, 2, 2, 3, 4, 4, 5];
      const energy = [1, 2, 2, 3, 4, 4, 5];
      const r = spearmanCorrelation(mood, energy, 7);
      expect(r).not.toBeNull();
      expect(r).toBeCloseTo(1, 6);
    });

    it("menghasilkan -1 untuk hubungan monotonik turun sempurna (mis. stress vs sleep)", () => {
      const stress = [5, 4, 4, 3, 2, 2, 1];
      const sleep = [4.5, 5.5, 5.5, 6.5, 7.5, 7.5, 8.5];
      const r = spearmanCorrelation(stress, sleep, 7);
      expect(r).not.toBeNull();
      expect(r).toBeCloseTo(-1, 6);
    });

    it("mengembalikan null bila jumlah sampel < minSample atau panjang berbeda", () => {
      expect(spearmanCorrelation([1, 2, 3], [1, 2, 3], 7)).toBeNull();
      expect(spearmanCorrelation([1, 2, 3], [1, 2], 2)).toBeNull();
    });

    it("mengembalikan null bila salah satu deret konstan (variansi 0)", () => {
      expect(
        spearmanCorrelation([3, 3, 3, 3, 3, 3, 3], [1, 2, 3, 4, 5, 6, 7], 7)
      ).toBeNull();
    });
  });

  describe("linearSlope", () => {
    it("menghitung kemiringan naik, turun, dan datar", () => {
      expect(linearSlope([1, 2, 3, 4, 5])).toBeCloseTo(1, 6);
      expect(linearSlope([5, 4, 3, 2, 1])).toBeCloseTo(-1, 6);
      expect(linearSlope([3, 3, 3, 3])).toBeCloseTo(0, 6);
      expect(linearSlope([3])).toBeNull();
    });
  });
});
