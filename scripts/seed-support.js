// ============================================================================
// Mindive — Seed Verified Support Center Contents (FR-11, AC-11.1)
//
// Jalankan: npm run seed:support
// ============================================================================

import "dotenv/config";
import { disconnectPrisma, prisma } from "../src/lib/prisma.js";

const SUPPORT_CONTENTS = [
  {
    slug: "layanan-sejiwa-119",
    title: "Layanan Konseling Psikologis SEJIWA (119 ext 8)",
    category: "emergency_contact",
    contactPhone: "119 ext 8",
    bodyMd: [
      "Layanan konseling psikologis gratis yang diinisiasi Kementerian Kesehatan RI dan HIMPSI.",
      "",
      "- **Nomor:** `119` lalu tekan ekstensi `8`",
      "- **Cakupan:** Dukungan psikologis awal bagi masyarakat yang membutuhkan ruang bicara aman.",
      "- **Catatan:** Jika Anda berada dalam situasi bahaya fisik mendesak, segera hubungi layanan gawat darurat `112` atau datangi IGD rumah sakit terdekat.",
    ].join("\n"),
  },
  {
    slug: "healing-119-kemenkes",
    title: "Layanan Dukungan Krisis Kemenkes RI (119 / 112)",
    category: "emergency_contact",
    contactPhone: "119",
    bodyMd: [
      "Saluran tanggap darurat nasional untuk bantuan kesehatan dan krisis mendesak 24 jam.",
      "",
      "- **Hotline Kemenkes:** `119`",
      "- **Layanan Darurat Terpadu:** `112`",
      "- **Saran:** Hubungi anggota keluarga atau orang terdekat yang Anda percaya agar tidak menghadapi situasi berat sendirian.",
    ].join("\n"),
  },
  {
    slug: "direktori-psikolog-himpsi",
    title: "Direktori Psikolog Klinis & Konseling Terverifikasi (HIMPSI)",
    category: "professional_reference",
    contactPhone: null,
    bodyMd: [
      "Mindive bukan alat diagnosis medis. Apabila pola stres, gangguan tidur, atau penurunan mood berlangsung berkepanjangan dan mengganggu aktivitas harian Anda, pertimbangkan berkonsultasi dengan profesional.",
      "",
      "- **Himpunan Psikologi Indonesia (HIMPSI):** https://himpsi.or.id",
      "- **Puskesmas / Poli Jiwa RSUD terdekat:** Tersedia layanan konseling psikolog klinis dengan rujukan BPJS Kesehatan.",
      "- **Tips persiapan konsultasi:** Anda dapat membawa ringkasan pola tidur dan energi dari dashboard Mindive sebagai bahan diskusi.",
    ].join("\n"),
  },
  {
    slug: "panduan-napas-478",
    title: "Panduan Praktis Teknik Pernapasan 4-7-8 (3 Menit)",
    category: "article",
    contactPhone: null,
    bodyMd: [
      "Teknik pernapasan **4-7-8** membantu memperlambat ritme napas saat tubuh terasa tegang atau pikiran penuh.",
      "",
      "1. Duduk atau bersandar dengan posisi nyaman.",
      "2. Tarik napas perlahan melalui hidung selama **4 detik**.",
      "3. Tahan napas secara lembut selama **7 detik**.",
      "4. Embuskan perlahan melalui mulut selama **8 detik**.",
      "5. Ulangi sebanyak **4 siklus** (sekitar 2–3 menit).",
    ].join("\n"),
  },
  {
    slug: "memahami-personal-baseline-mindive",
    title: "Cara Kerja Personal Baseline & Early Warning di Mindive",
    category: "article",
    contactPhone: null,
    bodyMd: [
      "Mindive membandingkan catatan harian Anda dengan kebiasaan Anda sendiri — bukan dengan standar orang lain.",
      "",
      "- **Status `insufficient_data` (< 7 catatan):** Sistem masih mengumpulkan data awal.",
      "- **Status `provisional` (7–13 catatan):** Rentang normal sementara dihitung memakai **median** dan **MAD**.",
      "- **Status `active` (>= 14 catatan):** Baseline penuh aktif dan **Early Warning** mulai memantau pergeseran pola.",
      "- **Sifat analisis:** Semua temuan adalah kecenderungan statistik untuk refleksi diri, bukan diagnosis medis.",
    ].join("\n"),
  },
];

async function main() {
  const adminRole = await prisma.userRole.findFirst({
    where: { role: "admin" },
    select: { userId: true },
  });
  const verifiedBy = adminRole?.userId ?? null;
  const now = new Date();

  for (const item of SUPPORT_CONTENTS) {
    await prisma.educationalContent.upsert({
      where: { slug: item.slug },
      update: {
        title: item.title,
        category: item.category,
        bodyMd: item.bodyMd,
        contactPhone: item.contactPhone,
        published: true,
        verifiedAt: now,
        verifiedBy,
      },
      create: {
        slug: item.slug,
        title: item.title,
        category: item.category,
        bodyMd: item.bodyMd,
        contactPhone: item.contactPhone,
        published: true,
        verifiedAt: now,
        verifiedBy,
      },
    });
  }

  console.log(`[seed-support] ${SUPPORT_CONTENTS.length} konten Support Center terverifikasi siap.`);
}

main()
  .catch((err) => {
    console.error("[seed-support] GAGAL:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
