import { describe, expect, it } from "vitest";
import { buildDemoDataset } from "../scripts/seed-demo.js";
import { computeBaselines, computeMetricBaseline } from "../src/engine/baseline.js";
import { detectInsights } from "../src/engine/insight.js";
import { buildEnginePayload } from "../src/engine/payload.js";
import { evaluateWarnings } from "../src/engine/warning.js";

function makeRecordsFromDemo(endDate = "2026-12-07") {
  return buildDemoDataset(endDate).map((r, idx) => ({
    id: `rec-${idx + 1}`,
    checkinDate: r.date,
    moodScore: r.mood,
    energyScore: r.energy,
    stressScore: r.stress,
    sleepHours: r.sleep,
    activities: [{ category: r.cat, intensity: r.intensity, durationMinutes: 180 }],
  }));
}

describe("Wellbeing Engine — Baseline, Warning, Insight & Privacy Payload", () => {
  describe("R-01..R-03 Personal Baseline", () => {
    it("mengembalikan insufficient_data bila n < 7 (AC-6.1, AC-5.2)", () => {
      const records = makeRecordsFromDemo().slice(0, 6);
      const res = computeBaselines(records);
      expect(res.coverageStatus).toBe("insufficient_data");
      expect(res.sampleSize).toBe(6);
      expect(res.baselines).toEqual([]);
    });

    it("mengembalikan active pada n = 7 secara default dan provisional bila activeSample = 14 (AC-6.4)", () => {
      const records7 = makeRecordsFromDemo().slice(0, 7);
      const activeAt7 = computeBaselines(records7);
      expect(activeAt7.coverageStatus).toBe("active");
      expect(activeAt7.baselines.length).toBe(4);
      expect(activeAt7.baselines.every((b) => b.status === "active")).toBe(true);

      const records10 = makeRecordsFromDemo().slice(0, 10);
      const res = computeBaselines(records10, { activeSample: 14 });
      expect(res.coverageStatus).toBe("provisional");
      expect(res.baselines.length).toBe(4);
      expect(res.baselines.every((b) => b.status === "provisional")).toBe(true);
    });

    it("menghitung band PRD §9.3 dengan tepat (median=3, MAD=0.5 => [2.25, 3.75])", () => {
      const sample = [
        2.5, 2.5, 2.5, 2.5, 2.5,
        3, 3, 3, 3,
        3.5, 3.5, 3.5, 3.5, 3.5,
      ];
      const baseline = computeMetricBaseline("energy", sample);
      expect(baseline).not.toBeNull();
      expect(baseline.status).toBe("active");
      expect(baseline.centerValue).toBe(3);
      expect(baseline.mad).toBe(0.5);
      expect(baseline.bandLower).toBe(2.25);
      expect(baseline.bandUpper).toBe(3.75);
    });

    it("menegakkan lebar minimum 1.0 saat MAD = 0", () => {
      const constant = Array.from({ length: 14 }, () => 3);
      const baseline = computeMetricBaseline("energy", constant);
      expect(baseline.centerValue).toBe(3);
      expect(baseline.mad).toBe(0);
      expect(baseline.bandLower).toBe(2.5);
      expect(baseline.bandUpper).toBe(3.5);
    });
  });

  describe("R-06..R-08 Early Warning", () => {
    it("tidak membuat warning bila baseline masih provisional (AC-7.2)", () => {
      const records = makeRecordsFromDemo().slice(-10);
      const { baselines } = computeBaselines(records, { activeSample: 14 });
      const res = evaluateWarnings(records, baselines);
      expect(res.warnings).toEqual([]);
    });

    it("tidak membuat warning bila catatan 7 hari terakhir < 3 (AC-7.3)", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      const { baselines } = computeBaselines(records);
      // Simulasikan referensi tanggal 6 hari setelah catatan terakhir (hanya 1 catatan dalam 7 hari)
      const res = evaluateWarnings(records, baselines, { nowDate: "2026-12-13" });
      expect(res.insufficientRecentData).toBe(true);
      expect(res.warnings).toEqual([]);
    });

    it("memicu severity alert pada dataset demo 26 hari (4/5 energi di bawah band, AC-7.1)", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      const { baselines } = computeBaselines(records);
      const res = evaluateWarnings(records, baselines, { nowDate: "2026-12-07" });

      const energyWarning = res.warnings.find((w) => w.metric === "energy");
      expect(energyWarning).toBeDefined();
      expect(energyWarning.severity).toBe("alert");
      expect(energyWarning.consecutiveDays).toBe(4);
      expect(energyWarning.evidenceText).toContain("4 dari 5 catatan terakhir");
      expect(energyWarning.evidenceText).toContain("energi di bawah rentang normal");
    });

    it("menurunkan sensitivitas satu tingkat saat MAD > 1.5 (R-08)", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      const highVarBaseline = [
        {
          metric: "energy",
          centerValue: 3.5,
          mad: 1.6,
          bandLower: 2.5,
          bandUpper: 4.5,
          status: "active",
        },
      ];
      // 4 dari 5 hari energi = 2 (< 2.5) -> normalnya alert, diturunkan ke watch karena MAD > 1.5
      const res = evaluateWarnings(records, highVarBaseline, {
        nowDate: "2026-12-07",
      });
      expect(res.warnings).toHaveLength(1);
      expect(res.warnings[0].severity).toBe("watch");
      expect(res.warnings[0].evidence.high_variability_downgraded).toBe(true);
    });

    it("menghormati cooldown 7 hari dan mengizinkan eskalasi watch -> alert (AC-7.4)", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      const { baselines } = computeBaselines(records);

      // Sudah ada alert 2 hari lalu -> ditahan cooldown
      const suppressed = evaluateWarnings(records, baselines, {
        nowDate: "2026-12-07",
        existingWarnings: [
          { metric: "energy", severity: "alert", status: "active", createdAt: "2026-12-05T00:00:00Z" },
        ],
      });
      expect(suppressed.warnings.find((w) => w.metric === "energy")).toBeUndefined();

      // Sebelumnya hanya watch 2 hari lalu -> sekarang alert, boleh eskalasi!
      const escalated = evaluateWarnings(records, baselines, {
        nowDate: "2026-12-07",
        existingWarnings: [
          { metric: "energy", severity: "watch", status: "active", createdAt: "2026-12-05T00:00:00Z" },
        ],
      });
      const w = escalated.warnings.find((x) => x.metric === "energy");
      expect(w).toBeDefined();
      expect(w.severity).toBe("alert");
    });

    it("menandai metrik untuk auto-resolve saat 3 check-in terakhir kembali dalam band (FR-7)", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      // Ubah 3 hari terakhir agar energi kembali normal (= 3)
      for (let i = records.length - 3; i < records.length; i++) {
        records[i].energyScore = 3;
      }
      const { baselines } = computeBaselines(records);
      const res = evaluateWarnings(records, baselines, { nowDate: "2026-12-07" });
      expect(res.resolvedMetrics).toContain("energy");
    });
  });

  describe("R-04..R-05 Pattern Insights & AC-5.3/AC-5.4 Guardrails", () => {
    it("mendeteksi pola pada dataset demo tanpa kata diagnosis maupun klaim kausal", () => {
      const records = makeRecordsFromDemo("2026-12-07");
      const { baselines } = computeBaselines(records);
      const insights = detectInsights(records, baselines);

      const types = insights.map((i) => i.insightType);
      expect(types).toContain("mood_energy_link");
      expect(types).toContain("stress_sleep_link");
      expect(types).toContain("activity_load_pattern");
      expect(types).toContain("rest_deficit_pattern");

      const forbiddenWords = [
        "menyebabkan",
        "disebabkan",
        "akibat dari",
        "burnout",
        "depresi",
        "diagnosis",
      ];

      for (const ins of insights) {
        const text = `${ins.fallbackSummary} ${ins.fallbackExplanation}`.toLowerCase();
        for (const word of forbiddenWords) {
          expect(text).not.toContain(word);
        }
      }
    });

    it("EnginePayload hanya memuat angka terstruktur dan bebas PII (AC-5.4)", () => {
      const records = makeRecordsFromDemo("2026-12-07").map((r) => ({
        ...r,
        note: "RAHASIA_CATATAN_PRIBADI",
        email: "rahasia@example.com",
        displayName: "Nama Rahasia",
      }));
      const { baselines } = computeBaselines(records);
      const insights = detectInsights(records, baselines);

      const payload = buildEnginePayload({
        periodStart: records[0].checkinDate,
        periodEnd: records[records.length - 1].checkinDate,
        sampleSize: records.length,
        records,
        baselines,
        insights,
        warnings: [],
        allowedRecommendations: ["breathing_478", "micro_break", "sleep_hygiene"],
      });

      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain("RAHASIA_CATATAN_PRIBADI");
      expect(serialized).not.toContain("rahasia@example.com");
      expect(serialized).not.toContain("Nama Rahasia");
      expect(payload.locale).toBe("id-ID");
      expect(payload.sample_size).toBe(26);
      expect(payload.metrics.length).toBe(4);
    });
  });
});
