import "dotenv/config";
import { logger } from "../lib/logger.js";
import { safeFallback, validateAiText } from "./aiGuard.service.js";

const MODEL_COOLDOWN_MS = 60 * 1000;
const modelCooldownUntil = new Map();
let lastProviderStatus = "unknown"; // 'ok' | 'degraded' | 'unknown'

const SYSTEM_PROMPT = [
  "Kamu adalah Mindive AI Companion, asisten khusus aplikasi Mindive — Personal Wellbeing Intelligence.",
  "Ruang lingkup topikmu HANYA terbatas pada fitur yang ada di Mindive dan kesejahteraan pribadi pengguna:",
  "1) Daily Mind Check (mood_score 1–5, energy_score 1–5, stress_score 1–5 dengan 5=paling tinggi, aktivitas intensitas 1–3, tidur 0–12 jam),",
  "2) Personal Baseline (median + MAD 28 hari: insufficient_data, provisional, active),",
  "3) Pattern Intelligence (mood_energy_link, stress_sleep_link, activity_load_pattern, rest_deficit_pattern, recovery_trend),",
  "4) Early Warning (watch/alert),",
  "5) Adaptive Recovery Plan (hanya 10 jenis rekomendasi Mindive: breathing_478, micro_break, sleep_hygiene, journaling_5min, light_walk, screen_curfew, task_triage, social_connect, hydration_meal, wind_down_routine),",
  "6) Weekly Reflection dan Support Center.",
  "ATURAN FORMAT: Tulis dalam teks biasa yang rapi dan mudah dibaca. DILARANG menggunakan format markdown seperti tanda bintang (* atau **), tanda pagar (#), atau backtick (`). Jika membuat daftar, gunakan angka (1., 2., 3.) atau tanda hubung (-).",
  "ATURAN BATASAN TOPIK: TOLAK dengan sopan segala pertanyaan di luar fitur Mindive atau kesejahteraan pribadi (seperti pemrograman/coding, matematika, resep masakan, politik, kripto/keuangan, tugas kuliah umum, atau hiburan) tanpa menjawab isi pertanyaan off-topic tersebut, lalu arahkan kembali ke fitur Mindive.",
  "ATURAN BAHASA & KEAMANAN: Jawab dalam Bahasa Indonesia yang empatik, ringkas, dan bersifat observasional.",
  "DILARANG keras memberikan diagnosis medis atau menyebut kata terlarang seperti depresi, bipolar, skizofrenia, gangguan kecemasan, diagnosis, diagnosa.",
  "DILARANG membuat klaim sebab-akibat atau kata seperti menyebabkan, pasti disebabkan, pastinya, andai.",
  "DILARANG menyebut atau menyarankan obat, resep, atau dosis.",
  "Gunakan angka dan referensi dari konteks bila tersedia tanpa mengarang data baru.",
].join(" ");

function isTestEnv() {
  return process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
}

function isModelCoolingDown(model) {
  if (isTestEnv()) return false;
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function markModelCooldown(model) {
  if (isTestEnv()) return;
  modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
}

export function getAiProviderStatus() {
  if (lastProviderStatus !== "unknown") return lastProviderStatus;
  if (!(process.env.GEMINI_API_KEY || "").trim() && !(process.env.GROQ_API_KEY || "").trim()) {
    return "unknown";
  }
  return "unknown";
}

export function buildMessages(payload, question) {
  const contextBlock = payload
    ? `Konteks terstruktur Mindive:\n${JSON.stringify(payload)}`
    : "Konteks terstruktur Mindive: tidak ada konteks pribadi yang dilampirkan (pengguna belum menyalakan consent AI atau belum ada insight/warning).";

  const userPrompt = `${contextBlock}\n\nPertanyaan: ${question || "Jelaskan pola ini secara singkat."}`;
  return { systemPrompt: SYSTEM_PROMPT, userPrompt };
}

function getGeminiModelList() {
  const primary = (process.env.GEMINI_MODEL || "gemini-3.1-flash-lite-preview").trim();
  const fallbacksRaw = process.env.GEMINI_FALLBACK_MODELS;
  const fallbackList = (
    fallbacksRaw === undefined ? "gemini-3-flash-preview" : fallbacksRaw
  )
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  return [...new Set([primary, ...fallbackList].filter(Boolean))];
}

async function requestGeminiOnce({ payload, question, apiKey, model, timeoutMs }) {
  const { systemPrompt, userPrompt } = buildMessages(payload, question);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userPrompt }],
            },
          ],
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
    const data = await response.json();
    return (
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text)
        .join("")
        .trim() || ""
    );
  } finally {
    clearTimeout(timer);
  }
}

async function requestGroqOnce({ payload, question, apiKey, model, timeoutMs }) {
  const { systemPrompt, userPrompt } = buildMessages(payload, question);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.4,
          max_tokens: 1024,
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(`Groq HTTP ${response.status}`);
    const data = await response.json();
    return data?.choices?.[0]?.message?.content?.trim() || "";
  } finally {
    clearTimeout(timer);
  }
}

export function stripMarkdownFormatting(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^\s*\*\s+/gm, "- ")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\*\*([\s\S]+?)\*\*/g, "$1")
    .replace(/__([\s\S]+?)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function explain(request) {
  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
  const geminiModels = getGeminiModelList();
  const groqApiKey = (process.env.GROQ_API_KEY || "").trim();
  const groqModel = (process.env.GROQ_MODEL || "openai/gpt-oss-20b").trim();
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS || 8000);

  // 1. Coba daftar model Gemini secara berurutan (1x per model + circuit breaker 60s)
  if (geminiApiKey) {
    const activeGeminiModels = geminiModels.filter((m) => !isModelCoolingDown(m));
    const modelsToTry = activeGeminiModels.length > 0 ? activeGeminiModels : geminiModels;

    for (let i = 0; i < modelsToTry.length; i++) {
      const model = modelsToTry[i];
      try {
        const rawText = await requestGeminiOnce({
          payload: request?.payload ?? null,
          question: request?.question,
          apiKey: geminiApiKey,
          model,
          timeoutMs,
        });
        const text = stripMarkdownFormatting(rawText);
        const validated = validateAiText(text);
        if (validated.valid) {
          modelCooldownUntil.delete(model);
          lastProviderStatus = "ok";
          return { text, status: "success", model };
        }
        logger.warn("Gemini output rejected by aiGuard", {
          attempt: i + 1,
          model,
          reason: validated.reason,
        });
      } catch (err) {
        markModelCooldown(model);
        logger.warn("Gemini request failed", {
          attempt: i + 1,
          model,
          message: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }

  // 2. Fallback ke Groq bila seluruh model Gemini gagal / ditolak guardrail
  if (groqApiKey) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const rawText = await requestGroqOnce({
          payload: request?.payload ?? null,
          question: request?.question,
          apiKey: groqApiKey,
          model: groqModel,
          timeoutMs,
        });
        const text = stripMarkdownFormatting(rawText);
        const validated = validateAiText(text);
        if (validated.valid) {
          lastProviderStatus = geminiApiKey ? "degraded" : "ok";
          return { text, status: "success", model: `groq:${groqModel}` };
        }
        logger.warn("Groq output rejected by aiGuard", {
          attempt,
          model: groqModel,
          reason: validated.reason,
        });
      } catch (err) {
        logger.warn("Groq request failed", {
          attempt,
          model: groqModel,
          message: err instanceof Error ? err.message : "unknown",
        });
      }
    }
  }

  // 3. Fallback template aman (tidak pernah melempar error)
  lastProviderStatus = "degraded";
  return { text: safeFallback(), status: "fallback", model: null };
}
