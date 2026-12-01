const forbiddenPatterns = [
  /\b(depresi|bipolar|skizofrenia|gangguan kecemasan|diagnosis|diagnosa)\b/i,
  /\b(andai|pastinya|pasti disebabkan|menyebabkan)\b/i,
  /\bobat|resep|dosis\b/i,
];

const crisisPatterns = [
  /\b(bunuh diri|ingin mati|mengakhiri hidup|tidak ingin hidup|self-harm|melukai diri)\b/i,
  /\bmenyakiti diri\b/i,
];

export function detectCrisis(message) {
  return crisisPatterns.some((pattern) => pattern.test(message));
}

export function validateAiText(text) {
  if (!text || typeof text !== "string") return { valid: false, reason: "empty" };
  if (forbiddenPatterns.some((pattern) => pattern.test(text))) {
    return { valid: false, reason: "diagnostic_or_causal_claim" };
  }
  return { valid: true };
}

export function safeFallback(disclaimer = "Ini analisis pola dari catatan Anda, bukan diagnosis medis.") {
  return `Maaf, saya belum dapat menjelaskan pola secara personal saat ini. Catatan Anda tetap aman dan dapat dilihat kembali di dashboard.\n\n${disclaimer}`;
}
