// ============================================================================
// Mindive — Wellbeing Engine Domain Constants & Recommendation Catalog
// Owner: B
// Rujukan: PRD-Mindive.md §9 & Lampiran C
// ============================================================================

export const RECOMMENDATION_CATALOG = Object.freeze({
  breathing_478: {
    recommendationType: "breathing_478",
    title: "Latihan napas 4-7-8",
    description:
      "Tarik napas 4 detik, tahan 7 detik, embuskan perlahan 8 detik selama beberapa siklus.",
    durationMinutes: 3,
    baseScore: 0.9,
    primaryTrigger: "stress_above_band",
  },
  micro_break: {
    recommendationType: "micro_break",
    title: "Jeda 10 menit setiap 90 menit",
    description:
      "Berhenti sejenak dari pekerjaan utama selama 10 menit untuk meregangkan tubuh dan menjauh dari layar.",
    durationMinutes: 10,
    baseScore: 0.85,
    primaryTrigger: "activity_load_pattern",
  },
  sleep_hygiene: {
    recommendationType: "sleep_hygiene",
    title: "Atur jam tidur & bangun konsisten",
    description:
      "Tentukan jam tidur dan bangun yang sama selama beberapa hari ke depan untuk menjaga ritme istirahat.",
    durationMinutes: null,
    baseScore: 0.92,
    primaryTrigger: "rest_deficit_pattern",
  },
  journaling_5min: {
    recommendationType: "journaling_5min",
    title: "Journaling 5 menit",
    description:
      "Tuliskan secara bebas tiga hal yang sedang memenuhi pikiran Anda saat ini tanpa menghakimi.",
    durationMinutes: 5,
    baseScore: 0.78,
    primaryTrigger: "mood_below_band",
  },
  light_walk: {
    recommendationType: "light_walk",
    title: "Jalan ringan 10 menit",
    description:
      "Berjalan santai di sekitar ruangan atau luar rumah selama 10 menit untuk menyegarkan energi.",
    durationMinutes: 10,
    baseScore: 0.8,
    primaryTrigger: "low_energy_low_activity",
  },
  screen_curfew: {
    recommendationType: "screen_curfew",
    title: "Matikan layar 60 menit sebelum tidur",
    description:
      "Kurangi paparan layar ponsel dan laptop satu jam sebelum tidur agar tubuh lebih siap beristirahat.",
    durationMinutes: null,
    baseScore: 0.83,
    primaryTrigger: "short_sleep_high_screen",
  },
  task_triage: {
    recommendationType: "task_triage",
    title: "Pilih 3 prioritas, pecah tugas besar",
    description:
      "Pilih maksimal tiga prioritas utama hari ini dan pecah tugas berat menjadi langkah kecil 15 menitan.",
    durationMinutes: 10,
    baseScore: 0.88,
    primaryTrigger: "high_stress_heavy_work_study",
  },
  social_connect: {
    recommendationType: "social_connect",
    title: "Hubungi satu orang terdekat",
    description:
      "Kirim pesan singkat atau berbincang ringan selama 15 menit dengan teman atau keluarga yang nyaman diajak bicara.",
    durationMinutes: 15,
    baseScore: 0.72,
    primaryTrigger: "repeated_low_mood",
  },
  hydration_meal: {
    recommendationType: "hydration_meal",
    title: "Jeda makan & minum cukup",
    description:
      "Pastikan tubuh terhidrasi dengan segelas air dan sempatkan makan teratur di sela aktivitas panjang.",
    durationMinutes: null,
    baseScore: 0.7,
    primaryTrigger: "low_energy_long_activity",
  },
  wind_down_routine: {
    recommendationType: "wind_down_routine",
    title: "Rutinitas relaksasi 20 menit sebelum tidur",
    description:
      "Lakukan aktivitas tenang seperti membaca ringan, peregangan, atau mandi air hangat 20 menit sebelum tidur.",
    durationMinutes: 20,
    baseScore: 0.81,
    primaryTrigger: "low_sleep_quality",
  },
});

export const MINDIVE_DISCLAIMER =
  "Ini analisis pola dari catatan Anda, bukan diagnosis medis.";
