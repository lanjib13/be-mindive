const forbiddenPatterns = [
  /\b(depresi|bipolar|skizofrenia|gangguan kecemasan|diagnosis|diagnosa)\b/i,
  /\b(andai|pastinya|pasti disebabkan|menyebabkan)\b/i,
  /\bobat|resep|dosis\b/i,
];

const crisisPatterns = [
  /\b(bunuh diri|ingin mati|mengakhiri hidup|tidak ingin hidup|self-harm|melukai diri)\b/i,
  /\bmenyakiti diri\b/i,
];

const WELLBEING_CONTEXT_PATTERN =
  /\b(mindive|mood|energi|energy|stres|stress|tidur|sleep|istirahat|lelah|capek|cemas|tenang|emosi|perasaan|check-in|checkin|baseline|insight|warning|recovery|refleksi|kebiasaan|aktivitas|jurnal|napas|relaksasi|dukungan|support center)\b/i;

const OFF_TOPIC_PATTERNS = [
  /\b(coding|koding|pemrograman|javascript|typescript|python|java|php|golang|html|css|sql|react|nextjs|laravel|buatkan kode|tulis kode|debug|syntax error|algoritma)\b/i,
  /\b(matematika|integral|turunan|persamaan kuadrat|rumus fisika|rumus kimia|soal ujian|pr sekolah)\b/i,
  /\b(bitcoin|crypto|kripto|ethereum|forex|saham|investasi saham|trading|judi|slot gacor)\b/i,
  /\b(resep|cara memasak|pemilu|partai politik|capres|prediksi bola|skor bola|cheat game|buatkan puisi|buatkan cerpen|buatkan makalah|buatkan esai|terjemahkan ke bahasa)\b/i,
];

export function detectCrisis(message) {
  return crisisPatterns.some((pattern) => pattern.test(message));
}

export function isOutOfScope(message) {
  if (!message || typeof message !== "string") return false;
  if (WELLBEING_CONTEXT_PATTERN.test(message)) return false;
  return OFF_TOPIC_PATTERNS.some((pattern) => pattern.test(message));
}

export function outOfScopeReply() {
  return "Maaf, saya adalah Mindive AI Companion yang hanya dapat membantu seputar fitur Mindive dan kesejahteraan pribadi Anda (Daily Mind Check, pola mood/energi/stres/tidur, Personal Baseline, Wellbeing Insight, Early Warning, Adaptive Recovery Plan, Weekly Reflection, dan Support Center). Silakan ajukan pertanyaan yang berkaitan dengan topik tersebut.";
}

export function validateAiText(text) {
  if (!text || typeof text !== "string") return { valid: false, reason: "empty" };
  if (forbiddenPatterns.some((pattern) => pattern.test(text))) {
    return { valid: false, reason: "diagnostic_or_causal_claim" };
  }
  return { valid: true };
}

export function safeFallback(
  disclaimer = "Ini analisis pola dari catatan Anda, bukan diagnosis medis.",
) {
  return `Maaf, saya belum dapat menjelaskan pola secara personal saat ini. Catatan Anda tetap aman dan dapat dilihat kembali di dashboard.\n\n${disclaimer}`;
}
