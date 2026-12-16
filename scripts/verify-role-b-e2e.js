// ============================================================================
// Mindive — End-to-End Integration Verification for Role B (CP-1 & CP-2)
// Owner: B · Menguji seluruh endpoint Role B terhadap Supabase LIVE
//
// Jalankan: npm run verify:e2e
// ============================================================================

import "dotenv/config";
import assert from "node:assert/strict";
import { disconnectPrisma, prisma } from "../src/lib/prisma.js";
import { createRoleBDevApp } from "./dev-role-b.js";

const EMAIL = process.env.SEED_EMAIL || "admin@gmail.com";
const PASSWORD = process.env.SEED_PASSWORD || "admin1234";

async function reqJson(baseUrl, pathname, opts = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers ?? {}),
    },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  return { status: res.status, body };
}

async function main() {
  const app = createRoleBDevApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // 1. Health check
    const health = await reqJson(baseUrl, "/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.checks.database, "ok");
    console.log("✔ [1/9] GET /api/health -> database ok");

    // 2. Login via Supabase Auth
    const login = await reqJson(baseUrl, "/dev/login", {
      method: "POST",
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    assert.equal(login.status, 200, `Login gagal: ${JSON.stringify(login.body)}`);
    const authHeader = { Authorization: `Bearer ${login.body.access_token}` };
    const userId = login.body.user_id;
    console.log(`✔ [2/9] Login Supabase Auth OK (${EMAIL})`);

    // 3. Unauthorized guard check
    const unauth = await reqJson(baseUrl, "/dashboard/summary");
    assert.equal(unauth.status, 401);
    console.log("✔ [3/9] Auth guard 401 tanpa Bearer token OK");

    // 4. Dashboard summary (AC-4.1..AC-4.4)
    const dash = await reqJson(baseUrl, "/dashboard/summary?range=14", {
      headers: authHeader,
    });
    assert.equal(dash.status, 200);
    assert.equal(dash.body.baseline_status, "active");
    assert.equal(dash.body.empty_state, false);
    assert.ok(dash.body.charts.mood.length >= 14);
    assert.ok(dash.body.charts.energy_stress.length >= 14);
    assert.ok(dash.body.charts.sleep.length >= 14);
    assert.ok(dash.body.latest_insight !== null);
    assert.ok(dash.body.active_warning !== null);
    console.log(
      `✔ [4/9] GET /api/dashboard/summary OK (streak=${dash.body.streak}, warning=${dash.body.active_warning.metric}:${dash.body.active_warning.severity})`
    );

    // 5. Baselines (cek konversi Decimal -> number!)
    const baselines = await reqJson(baseUrl, "/baselines", {
      headers: authHeader,
    });
    assert.equal(baselines.status, 200);
    assert.equal(baselines.body.coverage.status, "active");
    assert.equal(baselines.body.items.length, 4);
    for (const b of baselines.body.items) {
      assert.equal(typeof b.center_value, "number");
      assert.equal(typeof b.mad, "number");
      assert.equal(typeof b.band_lower, "number");
      assert.equal(typeof b.band_upper, "number");
    }
    console.log("✔ [5/9] GET /api/baselines OK (4 metrik aktif, semua Decimal -> number)");

    // 6. Warnings & Check-ins + AC-2.6 future date rejection
    const warnings = await reqJson(baseUrl, "/warnings?status=active", {
      headers: authHeader,
    });
    assert.equal(warnings.status, 200);
    assert.ok(warnings.body.items.length >= 1);
    assert.ok(warnings.body.items[0].evidence_text.length > 10);

    const checkins = await reqJson(baseUrl, "/checkins?limit=20", {
      headers: authHeader,
    });
    assert.equal(checkins.status, 200);
    assert.ok(checkins.body.total >= 26, `Expected >= 26 checkins, got ${checkins.body.total}`);

    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const futureRes = await reqJson(baseUrl, "/checkins", {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({
        checkin_date: tomorrow,
        mood_score: 3,
        energy_score: 3,
        stress_score: 3,
        activities: [{ category: "work", intensity: 2 }],
        lifestyle: { sleep_hours: 7 },
      }),
    });
    assert.equal(futureRes.status, 400);
    assert.equal(futureRes.body.error.code, "INVALID_DATE");
    console.log(`✔ [6/9] GET /api/warnings, GET /api/checkins (${checkins.body.total}), & tolak tanggal masa depan (400 INVALID_DATE) OK`);

    // 7. CP-2 Closed-Loop Recovery: pilih plan -> in_progress -> 2x feedback negatif -> urutan berubah!
    const insights = await reqJson(baseUrl, "/insights", { headers: authHeader });
    assert.equal(insights.status, 200);
    assert.ok(insights.body.items.length >= 1);
    const insightId = insights.body.items[0].id;

    const detailBefore = await reqJson(baseUrl, `/insights/${insightId}`, {
      headers: authHeader,
    });
    assert.equal(detailBefore.status, 200);
    assert.equal(detailBefore.body.recommendations.length, 3);
    const topRecBefore = detailBefore.body.recommendations[0].recommendation_type;

    const createdPlan = await reqJson(baseUrl, "/recovery/plans", {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({
        insight_id: insightId,
        recommendation_type: topRecBefore,
      }),
    });
    assert.equal(createdPlan.status, 201);
    const planId = createdPlan.body.id;

    const updatedPlan = await reqJson(baseUrl, `/recovery/plans/${planId}`, {
      method: "PATCH",
      headers: authHeader,
      body: JSON.stringify({ status: "in_progress" }),
    });
    assert.equal(updatedPlan.status, 200);

    const fb1 = await reqJson(baseUrl, `/recovery/plans/${planId}/feedback`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ helpful: false, condition_change: "same" }),
    });
    assert.equal(fb1.status, 201);

    const fb2 = await reqJson(baseUrl, `/recovery/plans/${planId}/feedback`, {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({ helpful: false, condition_change: "worse" }),
    });
    assert.equal(fb2.status, 201);
    assert.ok(fb2.body.personalization.adjustment <= -0.5);

    const detailAfter = await reqJson(baseUrl, `/insights/${insightId}`, {
      headers: authHeader,
    });
    assert.equal(detailAfter.status, 200);
    const topRecAfter = detailAfter.body.recommendations[0].recommendation_type;
    assert.notEqual(
      topRecAfter,
      topRecBefore,
      "Urutan rekomendasi harus berubah setelah 2 feedback negatif (CP-2 / AC-8.3)"
    );

    // Bersihkan plan & feedback uji sementara agar data demo tetap bersih
    await prisma.recoveryPlan.deleteMany({ where: { id: planId, userId } });
    console.log(
      `✔ [7/9] CP-2 Closed-Loop Recovery LULUS! Top rekomendasi berubah: ${topRecBefore} -> ${topRecAfter}`
    );

    // 8. Weekly Reflection
    const genRef = await reqJson(baseUrl, "/reflections/weekly/generate", {
      method: "POST",
      headers: authHeader,
      body: JSON.stringify({}),
    });
    assert.equal(genRef.status, 201);
    assert.ok(genRef.body.reflection_questions.length >= 2);

    const listRef = await reqJson(baseUrl, "/reflections/weekly", {
      headers: authHeader,
    });
    assert.equal(listRef.status, 200);
    assert.ok(listRef.body.items.length >= 1);
    console.log("✔ [8/9] POST & GET /api/reflections/weekly OK");

    // 9. Activities & Lifestyle endpoints
    const [acts, life] = await Promise.all([
      reqJson(baseUrl, "/activities", { headers: authHeader }),
      reqJson(baseUrl, "/lifestyle", { headers: authHeader }),
    ]);
    assert.equal(acts.status, 200);
    assert.equal(life.status, 200);
    assert.ok(acts.body.items.length >= 26);
    assert.ok(life.body.items.length >= 26);
    console.log("✔ [9/9] GET /api/activities & GET /api/lifestyle OK");

    console.log("\n✅ SEMUA VERIFIKASI END-TO-END PERAN B (CP-1 & CP-2) LULUS!");
  } finally {
    server.close();
    await disconnectPrisma();
  }
}

main().catch((err) => {
  console.error("\n❌ VERIFIKASI E2E GAGAL:", err);
  process.exitCode = 1;
});
