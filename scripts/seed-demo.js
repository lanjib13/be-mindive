// ============================================================================
// Mindive — Demo Data Seeder (26 Check-ins + Active Alert Pattern)
// Owner: B · Rujukan: PRD-Mindive.md §14.3, BACKEND-SPLIT.md §3
//
// Jalankan dengan: npm run seed:demo
// Opsi env:
//   DEMO_USER_ID=<uuid>   (opsional; jika kosong akan memakai profil pertama di DB)
// ============================================================================

import "dotenv/config";
import { runAnalysis } from "../src/engine/index.js";
import { disconnectPrisma, prisma } from "../src/lib/prisma.js";

function shiftIso(baseIso, deltaDays) {
  const d = new Date(`${baseIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Bangun dataset 26 hari deterministik:
 * - Hari 1..21: pola dasar stabil (energi sekitar 3–4, mood 3–4, stres 2–3, tidur 6.5–8.0 jam)
 * - Hari 22..26 (5 hari terakhir): energi turun [2, 2, 2, 3, 2], stres naik [4, 4, 5, 3, 4],
 *   tidur singkat [5.5, 5.5, 5.0, 6.0, 5.5], aktivitas work intensitas 3 -> memicu early warning `alert`
 *   dan beberapa insight pola personal (mood_energy_link, stress_sleep_link, activity_load_pattern, rest_deficit_pattern).
 */
export function buildDemoDataset(endDateIso = new Date().toISOString().slice(0, 10)) {
  const pattern21 = [
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "study", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 7.0, cat: "work", intensity: 2 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "exercise", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 2 },
    { mood: 4, energy: 3, stress: 2, sleep: 7.0, cat: "social", intensity: 1 },
    { mood: 4, energy: 4, stress: 2, sleep: 8.0, cat: "rest", intensity: 1 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 2 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "study", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 3 },
    { mood: 4, energy: 3, stress: 2, sleep: 7.0, cat: "exercise", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.5, cat: "study", intensity: 2 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "rest", intensity: 1 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "social", intensity: 1 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 3 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "exercise", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.5, cat: "study", intensity: 2 },
    { mood: 4, energy: 4, stress: 2, sleep: 7.5, cat: "rest", intensity: 1 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "work", intensity: 2 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.5, cat: "study", intensity: 2 },
  ];

  // 5 hari terakhir: 4 dari 5 energi = 2 (di bawah band), stres tinggi, tidur singkat
  const last5 = [
    { mood: 2, energy: 2, stress: 4, sleep: 5.5, cat: "work", intensity: 3 },
    { mood: 2, energy: 2, stress: 4, sleep: 5.5, cat: "work", intensity: 3 },
    { mood: 2, energy: 2, stress: 5, sleep: 5.0, cat: "work", intensity: 3 },
    { mood: 3, energy: 3, stress: 3, sleep: 6.0, cat: "rest", intensity: 1 },
    { mood: 2, energy: 2, stress: 4, sleep: 5.5, cat: "work", intensity: 3 },
  ];

  const all = [...pattern21, ...last5];
  const total = all.length;

  return all.map((item, idx) => ({
    date: shiftIso(endDateIso, idx - (total - 1)),
    ...item,
  }));
}

async function resolveDemoUserId() {
  if (process.env.DEMO_USER_ID) {
    return process.env.DEMO_USER_ID;
  }
  const firstProfile = await prisma.profile.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, displayName: true },
  });
  if (!firstProfile) {
    return null;
  }
  console.log(
    `[seed-demo] Menggunakan profil yang ditemukan: ${firstProfile.displayName} (${firstProfile.id})`
  );
  return firstProfile.id;
}

async function main() {
  const userId = await resolveDemoUserId();
  if (!userId) {
    console.log(
      "[seed-demo] Belum ada user di tabel `profiles`. Silakan buat akun demo di Supabase Auth (Authentication -> Users) terlebih dahulu, lalu jalankan ulang `npm run seed:demo`."
    );
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const dataset = buildDemoDataset(todayIso);

  console.log(
    `[seed-demo] Menyimpan ${dataset.length} catatan check-in (${dataset[0].date} s.d. ${dataset[dataset.length - 1].date})...`
  );

  for (const row of dataset) {
    const targetDate = new Date(`${row.date}T00:00:00.000Z`);

    const checkin = await prisma.dailyCheckin.upsert({
      where: { userId_checkinDate: { userId, checkinDate: targetDate } },
      update: {
        moodScore: row.mood,
        energyScore: row.energy,
        stressScore: row.stress,
        note: null,
      },
      create: {
        userId,
        checkinDate: targetDate,
        moodScore: row.mood,
        energyScore: row.energy,
        stressScore: row.stress,
        note: null,
      },
    });

    await prisma.activityLog.deleteMany({
      where: { userId, activityDate: targetDate },
    });
    await prisma.activityLog.create({
      data: {
        userId,
        checkinId: checkin.id,
        activityDate: targetDate,
        category: row.cat,
        intensity: row.intensity,
        durationMinutes: row.intensity === 3 ? 360 : 120,
      },
    });

    await prisma.lifestyleLog.upsert({
      where: { userId_logDate: { userId, logDate: targetDate } },
      update: {
        checkinId: checkin.id,
        sleepHours: row.sleep,
        sleepQuality: row.sleep >= 7 ? 4 : 2,
        screenBeforeBedMinutes: row.sleep < 6 ? 90 : 30,
      },
      create: {
        userId,
        checkinId: checkin.id,
        logDate: targetDate,
        sleepHours: row.sleep,
        sleepQuality: row.sleep >= 7 ? 4 : 2,
        screenBeforeBedMinutes: row.sleep < 6 ? 90 : 30,
      },
    });
  }

  const result = await runAnalysis({ userId, force: true });
  console.log("[seed-demo] Analisis selesai:", {
    status: result.status,
    baselineStatus: result.baselineStatus,
    sampleSize: result.sampleSize,
    insightsCreated: result.insights.map((i) => i.insightType),
    warningsCreated: result.warnings.map((w) => `${w.metric}:${w.severity}`),
  });
}

const isDirectRun =
  process.argv[1] && process.argv[1].endsWith("seed-demo.js");

if (isDirectRun) {
  main()
    .catch((err) => {
      console.error("[seed-demo] Error:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectPrisma();
    });
}
