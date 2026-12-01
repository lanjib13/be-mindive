import { describe, expect, it } from "vitest";
import { RECOMMENDATION_CATALOG } from "../src/types/domain.js";

describe("engine/personalization — catalog & D6 readiness", () => {
  it("memuat seluruh 10 jenis rekomendasi sesuai PRD Lampiran C", () => {
    expect(Object.keys(RECOMMENDATION_CATALOG)).toHaveLength(10);
    expect(RECOMMENDATION_CATALOG.breathing_478.baseScore).toBe(0.9);
    expect(RECOMMENDATION_CATALOG.sleep_hygiene.baseScore).toBe(0.92);
    expect(RECOMMENDATION_CATALOG.task_triage.baseScore).toBe(0.88);
  });

  // TODO (D6): Tambah unit test formula Laplace smoothing (§9.6):
  // - total < 2 => adjustment = 0
  // - breathing_478 (3 helpful, 1 not_helpful) => adjustment 0.333, effective 1.050
  // - condition_change === 'worse' => penalti -0.5
  // - adjustment <= -0.5 => demoted + butuh 2 feedback positif beruntun untuk pulih
});
