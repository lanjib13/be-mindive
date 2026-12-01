import { describe, expect, it } from "vitest";
import { runAnalysis } from "../src/engine/index.js";

describe("engine/index — D1 stub contract", () => {
  it("mengembalikan bentuk EngineResult valid dengan status insufficient_data", async () => {
    const result = await runAnalysis({
      userId: "00000000-0000-0000-0000-000000000001",
      now: new Date("2026-12-01T00:00:00Z"),
    });

    expect(result).toEqual({
      status: "insufficient_data",
      baselineStatus: "insufficient_data",
      sampleSize: 0,
      insights: [],
      warnings: [],
    });
  });
});
