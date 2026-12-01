// ============================================================================
// Mindive — Provision Demo/Admin Account in Supabase Auth + Profile + Role
// Owner: B (helper dev/demo untuk pengujian end-to-end)
//
// Jalankan:
//   node scripts/seed-user.js
// Opsional env:
//   SEED_EMAIL, SEED_PASSWORD, SEED_NAME, SEED_ROLE
// ============================================================================

import "dotenv/config";
import { disconnectPrisma, prisma } from "../src/lib/prisma.js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function supabaseAdminFetch(pathname, init = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw new Error(
      "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi di backend/.env"
    );
  }
  const url = `${SUPABASE_URL.replace(/\/$/, "")}${pathname}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, data: json };
}

async function findUserByEmail(email) {
  const res = await supabaseAdminFetch(
    `/auth/v1/admin/users?page=1&per_page=200`,
    { method: "GET" }
  );
  if (!res.ok) {
    throw new Error(
      `Gagal membaca daftar user Supabase Auth (${res.status}): ${JSON.stringify(res.data)}`
    );
  }
  const users = res.data?.users ?? [];
  return users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

async function main() {
  const email = process.env.SEED_EMAIL || "admin@gmail.com";
  const password = process.env.SEED_PASSWORD || "admin1234";
  const displayName = process.env.SEED_NAME || "Admin Mindive";
  const role = process.env.SEED_ROLE || "admin";

  let user = await findUserByEmail(email);

  if (!user) {
    const created = await supabaseAdminFetch("/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      }),
    });
    if (!created.ok) {
      throw new Error(
        `Gagal membuat user Supabase Auth (${created.status}): ${JSON.stringify(created.data)}`
      );
    }
    user = created.data;
    console.log(`[seed-user] Akun baru dibuat di Supabase Auth: ${email} (${user.id})`);
  } else {
    const updated = await supabaseAdminFetch(`/auth/v1/admin/users/${user.id}`, {
      method: "PUT",
      body: JSON.stringify({
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      }),
    });
    if (!updated.ok) {
      throw new Error(
        `Gagal memperbarui user Supabase Auth (${updated.status}): ${JSON.stringify(updated.data)}`
      );
    }
    console.log(`[seed-user] Akun sudah ada, diperbarui: ${email} (${user.id})`);
  }

  const now = new Date();

  // Pastikan profil lengkap (trigger handle_new_user sudah membuat baris dasarnya)
  await prisma.profile.upsert({
    where: { id: user.id },
    update: {
      displayName,
      activityProfile: "worker",
      onboardingCompleted: true,
      privacyConsentAt: now,
    },
    create: {
      id: user.id,
      displayName,
      activityProfile: "worker",
      onboardingCompleted: true,
      privacyConsentAt: now,
    },
  });

  // Set role pada tabel user_roles
  await prisma.userRole.upsert({
    where: { userId: user.id },
    update: { role },
    create: { userId: user.id, role },
  });

  // Catat consent privasi jika belum ada
  const existingConsent = await prisma.consentLog.findFirst({
    where: { userId: user.id, consentType: "privacy", granted: true },
  });
  if (!existingConsent) {
    await prisma.consentLog.create({
      data: {
        userId: user.id,
        consentType: "privacy",
        granted: true,
        version: "1.0",
      },
    });
  }

  console.log("[seed-user] Profil, consent, dan role siap:", {
    userId: user.id,
    email,
    role,
    onboardingCompleted: true,
  });
}

main()
  .catch((err) => {
    console.error("[seed-user] GAGAL:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
