import "dotenv/config";
import { validateAiText, safeFallback } from "./aiGuard.service.js";

async function requestOnce(payload) {
  const apiKey = process.env.GEMINI_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS || 8000);
  if (!apiKey) throw new Error("GEMINI_API_KEY belum diisi");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [{ text: `Konteks terstruktur Mindive:\n${JSON.stringify(payload.payload)}\n\nPertanyaan: ${payload.question || "Jelaskan pola ini secara singkat."}\nJawab dalam Bahasa Indonesia, empatik, non-diagnostik, tanpa klaim kausal.` }],
          }],
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
    const data = await response.json();
    return data?.candidates?.[0]?.content?.parts?.map((part) => part.text).join("") || "";
  } finally {
    clearTimeout(timer);
  }
}

export async function explain(request) {
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await requestOnce({ payload: request.payload, question: request.question });
      const validated = validateAiText(text);
      if (validated.valid) {
        return { text, status: "success", model };
      }
    } catch {
      // fallback di bawah
    }
  }
  return { text: safeFallback(), status: "fallback", model };
}
