import { z } from "zod";
import { errors } from "../lib/errors.js";
import { getPrisma } from "../lib/prisma.js";
import { toNumber } from "../lib/serialize.js";
import { validate } from "../lib/validate.js";
import { getAiProviderStatus } from "./gemini.service.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidUuid(id, field = "id") {
  if (!UUID_REGEX.test(String(id || ""))) {
    throw errors.validation({ [field]: `Format ${field} harus berupa UUID yang valid.` });
  }
}

const contentSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,80}$/),
  title: z.string().min(1).max(120),
  category: z.enum(["article", "emergency_contact", "professional_reference"]),
  body_md: z.string().min(1),
  contact_phone: z.string().nullable().optional(),
  published: z.boolean().optional().default(false),
  verified_at: z.string().datetime().nullable().optional(),
});

export const adminService = {
  async overview() {
    const prisma = getPrisma();
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [totalUsers, newUsers, checkins, profiles, fallbackCount, dauRows, wauRows] =
      await Promise.all([
        prisma.profile.count(),
        prisma.profile.count({ where: { createdAt: { gte: since } } }),
        prisma.dailyCheckin.count({ where: { createdAt: { gte: since } } }),
        prisma.profile.findMany({
          select: { activityProfile: true },
        }),
        prisma.wellbeingInsight.count({
          where: { aiStatus: "fallback", createdAt: { gte: dayAgo } },
        }),
        prisma.dailyCheckin.groupBy({
          by: ["userId"],
          where: { createdAt: { gte: dayAgo } },
        }),
        prisma.dailyCheckin.groupBy({
          by: ["userId"],
          where: { createdAt: { gte: since } },
        }),
      ]);
    const distribution = profiles.reduce((map, row) => {
      map[row.activityProfile] = (map[row.activityProfile] || 0) + 1;
      return map;
    }, {});
    return {
      total_users: totalUsers,
      new_users_7d: newUsers,
      checkins_7d: checkins,
      dau: dauRows.length,
      wau: wauRows.length,
      ai_fallback_rate: checkins ? Number((fallbackCount / checkins).toFixed(4)) : 0,
      activity_profile_distribution: Object.entries(distribution).map(
        ([activity_profile, total]) => ({
          activity_profile,
          total,
        }),
      ),
    };
  },

  async users({ search, role, page, limit }) {
    const prisma = getPrisma();
    const q = typeof search === "string" ? search.trim() : "";

    // Gunakan security-definer admin_user_directory() agar email ikut terbaca tanpa bocor data emosional
    try {
      const directoryRows = await prisma.$queryRaw`
        SELECT user_id, email, display_name, role, activity_profile, onboarding_completed, created_at
        FROM public.admin_user_directory()
      `;

      const qLower = q.toLowerCase();
      const filtered = directoryRows.filter((row) => {
        if (role && row.role !== role) return false;
        if (!qLower) return true;
        return (
          String(row.display_name || "").toLowerCase().includes(qLower) ||
          String(row.email || "").toLowerCase().includes(qLower) ||
          String(row.user_id || "").toLowerCase() === qLower
        );
      });

      const total = filtered.length;
      const start = (page - 1) * limit;
      const paged = filtered.slice(start, start + limit);

      return {
        items: paged.map((row) => ({
          user_id: row.user_id,
          email: row.email || "",
          display_name: row.display_name,
          role: row.role || "user",
          activity_profile: row.activity_profile,
          onboarding_completed: Boolean(row.onboarding_completed),
          created_at:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : new Date(row.created_at).toISOString(),
        })),
        page,
        limit,
        total,
      };
    } catch {
      // Fallback aman ke Prisma bila fungsi DB belum tersedia
      const skip = (page - 1) * limit;
      const where = {
        ...(q
          ? {
              OR: [
                { displayName: { contains: q, mode: "insensitive" } },
                ...(UUID_REGEX.test(q) ? [{ id: { equals: q } }] : []),
              ],
            }
          : {}),
        ...(role ? { userRole: { is: { role } } } : {}),
      };
      const [profiles, total] = await Promise.all([
        prisma.profile.findMany({
          where,
          include: { userRole: true },
          skip,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
        prisma.profile.count({ where }),
      ]);
      return {
        items: profiles.map((profile) => ({
          user_id: profile.id,
          email: "",
          display_name: profile.displayName,
          role: profile.userRole?.role || "user",
          activity_profile: profile.activityProfile,
          onboarding_completed: profile.onboardingCompleted,
          created_at: profile.createdAt.toISOString(),
        })),
        page,
        limit,
        total,
      };
    }
  },

  async updateRole(auth, id, body) {
    assertValidUuid(id, "id");
    const input = validate(z.object({ role: z.enum(["user", "admin"]) }), body);
    const prisma = getPrisma();
    const profile = await prisma.profile.findUnique({ where: { id } });
    if (!profile) throw errors.notFound("Pengguna tidak ditemukan.");

    await prisma.userRole.upsert({
      where: { userId: id },
      update: { role: input.role, grantedBy: auth.userId },
      create: { userId: id, role: input.role, grantedBy: auth.userId },
    });
    await prisma.auditLog.create({
      data: {
        actorId: auth.userId,
        action: "admin.user.role.update",
        targetTable: "user_roles",
        targetId: id,
        metadata: { role: input.role },
      },
    });
    return {
      user_id: profile.id,
      email: "",
      display_name: profile.displayName,
      role: input.role,
      activity_profile: profile.activityProfile,
      onboarding_completed: profile.onboardingCompleted,
      created_at: profile.createdAt.toISOString(),
    };
  },

  async listContents(published) {
    const where = published === undefined ? {} : { published };
    const rows = await getPrisma().educationalContent.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => this.serializeContent(row));
  },

  async createContent(auth, body) {
    const input = validate(contentSchema, body);
    if (input.category === "emergency_contact" && !input.contact_phone?.trim()) {
      throw errors.validation({
        contact_phone: "Nomor kontak wajib diisi untuk kategori emergency_contact.",
      });
    }

    const prisma = getPrisma();
    try {
      const row = await prisma.educationalContent.create({
        data: {
          slug: input.slug,
          title: input.title,
          category: input.category,
          bodyMd: input.body_md,
          contactPhone: input.contact_phone?.trim() || null,
          published: input.published,
          verifiedAt: input.verified_at ? new Date(input.verified_at) : null,
          verifiedBy: input.verified_at ? auth.userId : null,
        },
      });
      await prisma.auditLog.create({
        data: {
          actorId: auth.userId,
          action: "admin.content.create",
          targetTable: "educational_contents",
          targetId: row.id,
        },
      });
      return this.serializeContent(row);
    } catch (err) {
      if (err?.code === "P2002") {
        throw errors.conflict("SLUG_ALREADY_EXISTS", "Slug konten sudah digunakan.");
      }
      throw err;
    }
  },

  async updateContent(auth, id, body) {
    assertValidUuid(id, "id");
    const input = validate(
      contentSchema.partial().extend({
        slug: z.string().regex(/^[a-z0-9-]{3,80}$/).optional(),
      }),
      body,
    );
    const prisma = getPrisma();
    const existing = await prisma.educationalContent.findUnique({ where: { id } });
    if (!existing) throw errors.notFound("Konten tidak ditemukan.");

    const nextCategory = input.category ?? existing.category;
    const nextPhone =
      input.contact_phone !== undefined ? input.contact_phone : existing.contactPhone;
    if (nextCategory === "emergency_contact" && !nextPhone?.trim()) {
      throw errors.validation({
        contact_phone: "Nomor kontak wajib diisi untuk kategori emergency_contact.",
      });
    }

    try {
      const row = await prisma.educationalContent.update({
        where: { id },
        data: {
          ...(input.slug !== undefined && { slug: input.slug }),
          ...(input.title !== undefined && { title: input.title }),
          ...(input.category !== undefined && { category: input.category }),
          ...(input.body_md !== undefined && { bodyMd: input.body_md }),
          ...(input.contact_phone !== undefined && {
            contactPhone: input.contact_phone?.trim() || null,
          }),
          ...(input.published !== undefined && { published: input.published }),
          ...(input.verified_at !== undefined && {
            verifiedAt: input.verified_at ? new Date(input.verified_at) : null,
            verifiedBy: input.verified_at ? auth.userId : null,
          }),
        },
      });
      await prisma.auditLog.create({
        data: {
          actorId: auth.userId,
          action: "admin.content.update",
          targetTable: "educational_contents",
          targetId: id,
        },
      });
      return this.serializeContent(row);
    } catch (err) {
      if (err?.code === "P2002") {
        throw errors.conflict("SLUG_ALREADY_EXISTS", "Slug konten sudah digunakan.");
      }
      throw err;
    }
  },

  async deleteContent(auth, id) {
    assertValidUuid(id, "id");
    const prisma = getPrisma();
    const existing = await prisma.educationalContent.findUnique({ where: { id } });
    if (!existing) throw errors.notFound("Konten tidak ditemukan.");
    await prisma.educationalContent.delete({ where: { id } });
    await prisma.auditLog.create({
      data: {
        actorId: auth.userId,
        action: "admin.content.delete",
        targetTable: "educational_contents",
        targetId: id,
      },
    });
  },

  serializeContent(row) {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      category: row.category,
      body_md: row.bodyMd,
      contact_phone: row.contactPhone,
      published: row.published,
      verified_at: row.verifiedAt?.toISOString() || null,
      verified_by: row.verifiedBy,
      updated_at: row.updatedAt.toISOString(),
    };
  },

  async report(from, to) {
    const prisma = getPrisma();
    const start = new Date(`${from}T00:00:00.000Z`);
    const end = new Date(`${to}T23:59:59.999Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw errors.validation({ date_range: "Rentang tanggal tidak valid." });
    }

    const [rows, sleepRows] = await Promise.all([
      prisma.dailyCheckin.findMany({
        where: { checkinDate: { gte: start, lte: end } },
        select: { checkinDate: true, moodScore: true, energyScore: true, stressScore: true },
      }),
      prisma.lifestyleLog.findMany({
        where: { logDate: { gte: start, lte: end } },
        select: { logDate: true, sleepHours: true },
      }),
    ]);

    const grouped = new Map();
    for (const row of rows) {
      const day = row.checkinDate.toISOString().slice(0, 10);
      if (!grouped.has(day)) grouped.set(day, []);
      grouped.get(day).push(row);
    }

    const sleepByDay = new Map();
    for (const row of sleepRows) {
      const val = toNumber(row.sleepHours);
      if (val === null) continue;
      const day = row.logDate.toISOString().slice(0, 10);
      if (!sleepByDay.has(day)) sleepByDay.set(day, []);
      sleepByDay.get(day).push(val);
    }

    const output = [];
    let suppressed = 0;
    for (const [day, items] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (items.length < 10) {
        suppressed++;
        continue;
      }
      const avg = (key) =>
        Number((items.reduce((sum, row) => sum + row[key], 0) / items.length).toFixed(2));
      const daySleeps = sleepByDay.get(day) || [];
      const avgSleep =
        daySleeps.length >= 10
          ? Number((daySleeps.reduce((s, v) => s + v, 0) / daySleeps.length).toFixed(2))
          : null;

      output.push({
        day,
        checkins: items.length,
        avg_mood: avg("moodScore"),
        avg_energy: avg("energyScore"),
        avg_stress: avg("stressScore"),
        avg_sleep: avgSleep,
      });
    }
    return { from, to, rows: output, suppressed_rows: suppressed };
  },

  async system() {
    const prisma = getPrisma();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const fallback = await prisma.wellbeingInsight.count({
      where: { aiStatus: "fallback", createdAt: { gte: since } },
    });
    return {
      api_status: "ok",
      avg_latency_ms: 0,
      ai_fallback_24h: fallback,
      error_rate: 0,
      gemini_status: getAiProviderStatus(),
      checked_at: new Date().toISOString(),
    };
  },
};
