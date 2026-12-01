import { describe, expect, it } from "vitest";
import { detectCrisis, validateAiText } from "../src/services/aiGuard.service.js";

describe("A — AI guardrail", () => {
  it("mendeteksi pertanyaan krisis", () => {
    expect(detectCrisis("Saya ingin bunuh diri")).toBe(true);
  });

  it("menolak diagnosis atau klaim kausal", () => {
    expect(validateAiText("Ini pasti disebabkan oleh kurang tidur").valid).toBe(false);
    expect(validateAiText("Catatan Anda menunjukkan pola yang perlu diperhatikan").valid).toBe(true);
  });
});
