import { getPrisma } from "../lib/prisma.js";
import { errors } from "../lib/errors.js";

export const supportService = {
  async list(category) {
    const prisma = getPrisma();
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const rows = await prisma.educationalContent.findMany({
      where: {
        published: true,
        verifiedAt: { gte: cutoff },
        ...(category ? { category } : {}),
      },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      category: row.category,
      verified_at: row.verifiedAt?.toISOString() || null,
    }));
  },

  async getBySlug(slug) {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const row = await getPrisma().educationalContent.findFirst({
      where: { slug, published: true, verifiedAt: { gte: cutoff } },
    });
    if (!row) throw errors.notFound("Konten tidak ditemukan.");
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      category: row.category,
      body_md: row.bodyMd,
      contact_phone: row.contactPhone,
      published: row.published,
      verified_by: row.verifiedBy,
      verified_at: row.verifiedAt?.toISOString() || null,
      updated_at: row.updatedAt.toISOString(),
      disclaimer: "Mindive bukan layanan darurat dan bukan pengganti bantuan profesional.",
    };
  },
};
