import { getPrisma } from "../lib/prisma.js";
import { errors } from "../lib/errors.js";
import { getSupabaseAdmin } from "../lib/supabaseAdmin.js";
import { evictUserTokenCache } from "../middleware/requireAuth.js";
import { resolveAvatarCharacter } from "../types/enums.js";

async function persistAvatarCharacter(userId, avatarCharacter) {
  const normalized = resolveAvatarCharacter(avatarCharacter);
  const supabase = getSupabaseAdmin();
  const { data: userRes } = await supabase.auth.admin.getUserById(userId);
  const existingMeta =
    userRes?.user?.user_metadata && typeof userRes.user.user_metadata === "object"
      ? userRes.user.user_metadata
      : {};
  await supabase.auth.admin.updateUserById(userId, {
    user_metadata: { ...existingMeta, avatar_character: normalized },
  });
  evictUserTokenCache(userId);
  return normalized;
}

function serializeProfile(profile, role, email, avatarCharacter) {
  if (!profile) throw errors.notFound("Profil tidak ditemukan.");
  return {
    id: profile.id,
    display_name: profile.displayName,
    birth_year: profile.birthYear,
    activity_profile: profile.activityProfile,
    active_hours: profile.activeHours,
    timezone: profile.timezone,
    avatar_character: resolveAvatarCharacter(avatarCharacter),
    onboarding_completed: profile.onboardingCompleted,
    privacy_consent_at: profile.privacyConsentAt?.toISOString() || null,
    ai_data_consent: profile.aiDataConsent,
    ai_data_consent_at: profile.aiDataConsentAt?.toISOString() || null,
    role,
    email,
  };
}

export const profileService = {
  async getMe(auth) {
    const prisma = getPrisma();
    const profile = await prisma.profile.findUnique({ where: { id: auth.userId } });
    return serializeProfile(profile, auth.role, auth.email, auth.avatarCharacter);
  },

  async updateProfile(auth, input) {
    const prisma = getPrisma();
    const profile = await prisma.profile.update({
      where: { id: auth.userId },
      data: {
        ...(input.display_name !== undefined && { displayName: input.display_name }),
        ...(input.birth_year !== undefined && { birthYear: input.birth_year }),
        ...(input.activity_profile !== undefined && { activityProfile: input.activity_profile }),
        ...(input.active_hours !== undefined && { activeHours: input.active_hours }),
        ...(input.timezone !== undefined && { timezone: input.timezone }),
      },
    });
    const avatarCharacter =
      input.avatar_character !== undefined
        ? await persistAvatarCharacter(auth.userId, input.avatar_character)
        : auth.avatarCharacter;
    return serializeProfile(profile, auth.role, auth.email, avatarCharacter);
  },

  async recordConsent(auth, input) {
    const prisma = getPrisma();
    const now = new Date();
    const log = await prisma.$transaction(async (tx) => {
      const created = await tx.consentLog.create({
        data: {
          userId: auth.userId,
          consentType: input.consent_type,
          granted: input.granted,
          version: input.version,
        },
      });
      if (input.consent_type === "privacy" && input.granted) {
        await tx.profile.update({
          where: { id: auth.userId },
          data: { privacyConsentAt: now },
        });
      }
      if (input.consent_type === "ai_data") {
        await tx.profile.update({
          where: { id: auth.userId },
          data: { aiDataConsent: input.granted, aiDataConsentAt: now },
        });
      }
      return created;
    });
    return {
      id: log.id,
      consent_type: log.consentType,
      granted: log.granted,
      version: log.version,
      created_at: log.createdAt.toISOString(),
    };
  },

  async completeOnboarding(auth, input) {
    const prisma = getPrisma();
    const profile = await prisma.profile.findUnique({ where: { id: auth.userId } });
    if (!profile?.privacyConsentAt) {
      throw errors.conflict(
        "CONSENT_REQUIRED",
        "Persetujuan privasi wajib diberikan sebelum menyelesaikan onboarding.",
      );
    }
    const updated = await prisma.profile.update({
      where: { id: auth.userId },
      data: {
        displayName: input.display_name,
        activityProfile: input.activity_profile,
        activeHours: input.active_hours || null,
        timezone: input.timezone || "Asia/Jakarta",
        onboardingCompleted: true,
      },
    });
    const avatarCharacter =
      input.avatar_character !== undefined
        ? await persistAvatarCharacter(auth.userId, input.avatar_character)
        : auth.avatarCharacter;
    return serializeProfile(updated, auth.role, auth.email, avatarCharacter);
  },
};
