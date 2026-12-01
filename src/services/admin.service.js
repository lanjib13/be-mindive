import { z } from "zod";
import { getPrisma } from "../lib/prisma.js";
import { errors } from "../lib/errors.js";
import { validate } from "../lib/validate.js";

const contentSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,80}$/),
  title: z.string().min(1).max(120),
  category: z.enum(["article", "emergency_contact", "professional_reference"]),
  body_md: z.string(),
  contact_phone: z.string().nullable().optional(),
  published: z.boolean().optional().default(false),
  verified_at: z.string().datetime().nullable().optional(),
});

export const adminService = {
  async overview() {
    const prisma = getPrisma();
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [totalUsers, newUsers, checkins, profiles, fallbackCount] = await Promise.all([
      prisma.profile.count(),
      prisma.profile.count({ where: { createdAt: { gte: since } } }),
      prisma.dailyCheckin.count({ where: { createdAt: { gte: since } } }),
      prisma.profile.findMany({
        select: { activityProfile: true },
      }),
      prisma.wellbeingInsight.count({ where: { aiStatus: "fallback", createdAt: { gte: dayAgo } } }),
    ]);
    const [dau, wau] = await Promise.all([
      prisma.dailyCheckin.groupBy({ by: ["userId"], where: { createdAt: { gte: dayAgo } } }).then((r) => r.length),
      prisma.dailyCheckin.groupBy({ by: ["userId"], where: { createdAt: { gte: since } } }).then((r) => r.length),
    ]);
    const distribution = profiles.reduce((map, row) => {
      map[row.activityProfile] = (map[row.activityProfile] || 0) + 1;
      return map;
    }, {});
    return {
      total_users: totalUsers,
      new_users_7d: newUsers,
      checkins_7d: checkins,
      dau,
      wau,
      ai_fallback_rate: checkins ? Number((fallbackCount / checkins).toFixed(4)) : 0,
      activity_profile_distribution: Object.entries(distribution).map(([activity_profile, total]) => ({
        activity_profile,
        total,
      })),
    };
  },

  async users({ search, role, page, limit }) {
    const prisma = getPrisma();
    const skip = (page - 1) * limit;
    const where = {
      ...(search ? {
        OR: [
          { displayName: { contains: search, mode: "insensitive" } },
          { id: { equals: search } },
        ],
      } : {}),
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
  },

  async updateRole(auth, id, body) {
    const input = z.object({ role: z.enum(["user", "admin"]) }).parse(body);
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
    const rows = await getPrisma().educationalContent.findMany({ where, orderBy: { updatedAt: "desc" } });
    return rows.map((row) => ({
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
    }));
  },

  async createContent(auth, body) {
    const input = validate(contentSchema, body);
    const prisma = getPrisma();
    const row = await prisma.educationalContent.create({
      data: {
        slug: input.slug,
        title: input.title,
        category: input.category,
        bodyMd: input.body_md,
        contactPhone: input.contact_phone || null,
        published: input.published,
        verifiedAt: input.verified_at ? new Date(input.verified_at) : null,
        verifiedBy: input.verified_at ? auth.userId : null,
      },
    });
    await prisma.auditLog.create({
      data: { actorId: auth.userId, action: "admin.content.create", targetTable: "educational_contents", targetId: row.id },
    });
    return this.serializeContent(row);
  },

  async updateContent(auth, id, body) {
    const input = validate(contentSchema.partial().extend({
      slug: z.string().regex(/^[a-z0-9-]{3,80}$/).optional(),
    }), body);
    const prisma = getPrisma();
    const existing = await prisma.educationalContent.findUnique({ where: { id } });
    if (!existing) throw errors.notFound("Konten tidak ditemukan.");
    const row = await prisma.educationalContent.update({
      where: { id },
      data: {
        ...(input.slug !== undefined && { slug: input.slug }),
        ...(input.title !== undefined && { title: input.title }),
        ...(input.category !== undefined && { category: input.category }),
        ...(input.body_md !== undefined && { bodyMd: input.body_md }),
        ...(input.contact_phone !== undefined && { contactPhone: input.contact_phone }),
        ...(input.published !== undefined && { published: input.published }),
        ...(input.verified_at !== undefined && {
          verifiedAt: input.verified_at ? new Date(input.verified_at) : null,
          verifiedBy: input.verified_at ? auth.userId : null,
        }),
      },
    });
    await prisma.auditLog.create({
      data: { actorId: auth.userId, action: "admin.content.update", targetTable: "educational_contents", targetId: id },
    });
    return this.serializeContent(row);
  },

  async deleteContent(auth, id) {
    const prisma = getPrisma();
    const existing = await prisma.educationalContent.findUnique({ where: { id } });
    if (!existing) throw errors.notFound("Konten tidak ditemukan.");
    await prisma.educationalContent.delete({ where: { id } });
    await prisma.auditLog.create({
      data: { actorId: auth.userId, action: "admin.content.delete", targetTable: "educational_contents", targetId: id },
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
    const rows = await prisma.dailyCheckin.findMany({
      where: { checkinDate: { gte: start, lte: end } },
      select: { checkinDate: true, moodScore: true, energyScore: true, stressScore: true },
    });
    const grouped = new Map();
    for (const row of rows) {
      const day = row.checkinDate.toISOString().slice(0, 10);
      if (!grouped.has(day)) grouped.set(day, []);
      grouped.get(day).push(row);
    }
    const output = [];
    let suppressed = 0;
    for (const [day, items] of grouped) {
      if (items.length < 10) {
        suppressed++;
        continue;
      }
      const avg = (key) => items.reduce((sum, row) => sum + row[key], 0) / items.length;
      output.push({
        day,
        checkins: items.length,
        avg_mood: avg("moodScore"),
        avg_energy: avg("energyScore"),
        avg_stress: avg("stressScore"),
        avg_sleep: null,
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
      gemini_status: process.env.GEMINI_API_KEY ? "unknown" : "unknown",
      checked_at: new Date().toISOString(),
    };
  },
};
