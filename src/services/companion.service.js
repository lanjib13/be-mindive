import { randomUUID } from "crypto";
import { getPrisma } from "../lib/prisma.js";
import { explain } from "./gemini.service.js";
import { detectCrisis, safeFallback } from "./aiGuard.service.js";
import { errors } from "../lib/errors.js";

export const companionService = {
  async ask(auth, body) {
    if (!body.message || body.message.length > 500) {
      throw errors.validation({ message: "Pesan harus 1–500 karakter." });
    }
    const prisma = getPrisma();
    const profile = await prisma.profile.findUnique({ where: { id: auth.userId } });
    const threadId = body.thread_id || randomUUID();
    const crisis = detectCrisis(body.message);

    let usedContext = [];
    let payload = null;
    if (!crisis && profile?.aiDataConsent) {
      const [insights, warnings] = await Promise.all([
        prisma.wellbeingInsight.findMany({
          where: { userId: auth.userId },
          orderBy: { createdAt: "desc" },
          take: 3,
        }),
        prisma.earlyWarning.findMany({
          where: { userId: auth.userId, status: "active" },
          orderBy: { createdAt: "desc" },
          take: 3,
        }),
      ]);
      payload = {
        locale: "id-ID",
        insights: insights.map((row) => ({
          id: row.id,
          type: row.insightType,
          period: { start: row.periodStart.toISOString().slice(0, 10), end: row.periodEnd.toISOString().slice(0, 10) },
          sample_size: row.sampleSize,
          engine_payload: row.enginePayload,
        })),
        warnings: warnings.map((row) => ({
          id: row.id,
          metric: row.metric,
          severity: row.severity,
          consecutive_days: row.consecutiveDays,
          current_value: Number(row.currentValue),
          baseline_value: Number(row.baselineValue),
        })),
      };
      usedContext = [
        ...insights.map((row) => `insight:${row.id}`),
        ...warnings.map((row) => `warning:${row.id}`),
      ];
    }

    let result;
    if (crisis) {
      result = {
        text: "Untuk situasi darurat atau krisis, pertimbangkan menghubungi layanan bantuan terdekat atau orang terpercaya. Anda dapat membuka Support Center untuk kontak terverifikasi.",
        status: "fallback",
        model: null,
      };
    } else {
      result = await explain({
        payload,
        locale: "id-ID",
        question: body.message,
      });
    }

    await prisma.$transaction([
      prisma.aiConversation.create({
        data: {
          userId: auth.userId,
          threadId,
          role: "user",
          message: body.message,
          contextRefs: usedContext,
          flagged: crisis,
        },
      }),
      prisma.aiConversation.create({
        data: {
          userId: auth.userId,
          threadId,
          role: "assistant",
          message: result.text,
          contextRefs: usedContext,
          flagged: crisis,
        },
      }),
    ]);

    return {
      thread_id: threadId,
      reply: result.text,
      used_context: usedContext,
      ai_status: result.status,
      support_cta: crisis,
      disclaimer: "Mindive adalah alat analisis pola, bukan diagnosis medis.",
    };
  },

  async list(auth, threadId) {
    if (!threadId) throw errors.validation({ thread_id: "thread_id wajib diisi." });
    const rows = await getPrisma().aiConversation.findMany({
      where: { userId: auth.userId, threadId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      thread_id: row.threadId,
      role: row.role,
      message: row.message,
      context_refs: row.contextRefs,
      flagged: row.flagged,
      created_at: row.createdAt.toISOString(),
    }));
  },

  async delete(auth, threadId) {
    const prisma = getPrisma();
    const found = await prisma.aiConversation.findFirst({
      where: { userId: auth.userId, threadId },
      select: { id: true },
    });
    if (!found) throw errors.notFound("Percakapan tidak ditemukan.");
    await prisma.aiConversation.deleteMany({ where: { userId: auth.userId, threadId } });
  },
};
