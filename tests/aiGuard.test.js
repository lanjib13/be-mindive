import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    aiConversation: {
      count: vi.fn(),
      create: vi.fn(),
    },
    profile: {
      findUnique: vi.fn(),
    },
    wellbeingInsight: {
      findMany: vi.fn(),
    },
    earlyWarning: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("../src/lib/prisma.js", () => ({
  getPrisma: () => mockPrisma,
  prisma: mockPrisma,
  disconnectPrisma: vi.fn(),
}));

import {
  detectCrisis,
  isOutOfScope,
  safeFallback,
  validateAiText,
} from "../src/services/aiGuard.service.js";
import { companionService } from "../src/services/companion.service.js";
import { explain } from "../src/services/gemini.service.js";

describe("A — AI guardrail & domain scope", () => {
  it("mendeteksi pertanyaan krisis", () => {
    expect(detectCrisis("Saya ingin bunuh diri")).toBe(true);
  });

  it("menolak diagnosis atau klaim kausal", () => {
    expect(validateAiText("Ini pasti disebabkan oleh kurang tidur").valid).toBe(false);
    expect(validateAiText("Catatan Anda menunjukkan pola yang perlu diperhatikan").valid).toBe(true);
  });

  it("memblokir topik di luar Mindive & kesejahteraan (isOutOfScope)", () => {
    expect(isOutOfScope("Buatkan kode Python kalkulator")).toBe(true);
    expect(isOutOfScope("Resep nasi goreng spesial")).toBe(true);
    expect(isOutOfScope("Prediksi harga bitcoin besok")).toBe(true);
  });

  it("tetap mengizinkan pertanyaan seputar Mindive atau kesejahteraan meski menyebut aktivitas kerja", () => {
    expect(isOutOfScope("Kerja coding bikin stres dan tidur cuma 5 jam")).toBe(false);
    expect(isOutOfScope("Jelaskan pola energi saya minggu ini")).toBe(false);
  });
});

describe("A — Gemini multi-model -> Groq fallback chain", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_MODEL = "gemini-3-flash-preview";
    process.env.GEMINI_FALLBACK_MODELS = "gemini-3.1-flash-lite-preview";
    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GROQ_MODEL = "openai/gpt-oss-20b";
    process.env.AI_TIMEOUT_MS = "2000";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...savedEnv };
  });

  it("memakai Gemini utama saat berhasil tanpa memanggil fallback atau Groq", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: "Catatan Anda menunjukkan energi lebih stabil saat tidur cukup." }],
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await explain({ payload: null, locale: "id-ID", question: "Bagaimana pola saya?" });

    expect(res.status).toBe("success");
    expect(res.model).toBe("gemini-3-flash-preview");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("gemini-3-flash-preview");
  });

  it("beralih ke Gemini cadangan (gemini-3.1-flash-lite-preview) saat Gemini utama HTTP 503", async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes("gemini-3-flash-preview")) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: "Anda bisa mencoba latihan napas 4-7-8 selama 3 menit." }],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await explain({ payload: null, locale: "id-ID", question: "Langkah kecil?" });

    expect(res.status).toBe("success");
    expect(res.model).toBe("gemini-3.1-flash-lite-preview");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("gemini-3.1-flash-lite-preview");
  });

  it("otomatis fallback ke Groq saat seluruh model Gemini gagal", async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: "Coba jeda singkat 5 menit dan tarik napas perlahan.",
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await explain({ payload: null, locale: "id-ID", question: "Langkah kecil?" });

    expect(res.status).toBe("success");
    expect(res.model).toBe("groq:openai/gpt-oss-20b");
    expect(res.text).toContain("napas perlahan");
    expect(fetchMock).toHaveBeenCalledTimes(3); // 2 model Gemini + 1 Groq
  });

  it("langsung memakai Groq saat GEMINI_API_KEY kosong", async () => {
    process.env.GEMINI_API_KEY = "";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "Pola tidur Anda patut diperhatikan minggu ini.",
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await explain({ payload: null, locale: "id-ID", question: "Ringkasan?" });

    expect(res.status).toBe("success");
    expect(res.model).toBe("groq:openai/gpt-oss-20b");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("api.groq.com");
  });

  it("kembali ke safeFallback tanpa throw bila Gemini & Groq sama-sama gagal atau melanggar guardrail", async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: "Ini diagnosis depresi yang disebabkan kurang tidur.",
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await explain({ payload: null, locale: "id-ID", question: "Apa ini?" });

    expect(res.status).toBe("fallback");
    expect(res.model).toBeNull();
    expect(res.text).toBe(safeFallback());
  });
});

describe("A — Daily chatbot limit (companionService)", () => {
  const savedEnv = { ...process.env };
  const auth = { userId: "00000000-0000-0000-0000-000000000099", role: "user", email: "u@test.com" };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AI_DAILY_LIMIT = "20";
    mockPrisma.profile.findUnique.mockResolvedValue({ aiDataConsent: false });
    mockPrisma.aiConversation.create.mockImplementation((args) => args);
    mockPrisma.$transaction.mockResolvedValue([]);
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it("menolak pesan normal dengan 429 AI_DAILY_LIMIT_REACHED saat kuota harian habis", async () => {
    mockPrisma.aiConversation.count.mockResolvedValue(20);

    await expect(
      companionService.ask(auth, { message: "Bagaimana pola tidur saya?" }),
    ).rejects.toMatchObject({
      status: 429,
      code: "AI_DAILY_LIMIT_REACHED",
      details: expect.objectContaining({
        daily_limit: 20,
        used_today: 20,
        remaining_today: 0,
      }),
    });
  });

  it("tetap memproses pesan krisis (support_cta: true) walau kuota harian sudah penuh", async () => {
    mockPrisma.aiConversation.count.mockResolvedValue(20);

    const res = await companionService.ask(auth, {
      message: "Saya merasa ingin bunuh diri",
    });

    expect(res.support_cta).toBe(true);
    expect(res.reply).toContain("Support Center");
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
