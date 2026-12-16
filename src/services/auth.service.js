import { z } from "zod";
import { getSupabaseAdmin } from "../lib/supabaseAdmin.js";
import { createSupabaseUserClient } from "../lib/supabaseUser.js";
import { getPrisma } from "../lib/prisma.js";
import { AppError, errors } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { validate } from "../lib/validate.js";
import { evictTokenCache } from "../middleware/requireAuth.js";
import {
  AVATAR_CHARACTERS,
  DEFAULT_AVATAR_CHARACTER,
  resolveAvatarCharacter,
} from "../types/enums.js";

const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(72),
  display_name: z.string().min(2).max(40),
  activity_profile: z.enum(["student", "worker", "general", "other"]).optional().default("general"),
  avatar_character: z.enum(AVATAR_CHARACTERS).optional().default(DEFAULT_AVATAR_CHARACTER),
  privacy_consent: z.literal(true, { errorMap: () => ({ message: "Persetujuan privasi wajib diberikan." }) }),
  consent_version: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  remember_me: z.boolean().optional().default(false),
});

const invalidCredentials = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Email atau password tidak cocok. Silakan coba lagi.", {});

function redirectFor(profile, role, emailVerified) {
  if (!emailVerified) return "/verify-email";
  if (!profile?.onboardingCompleted) return "/onboarding";
  return role === "admin" ? "/admin" : "/dashboard";
}

async function getAuthContext(user) {
  const prisma = getPrisma();
  const [profile, roleRow] = await Promise.all([
    prisma.profile.findUnique({ where: { id: user.id } }),
    prisma.userRole.findUnique({ where: { userId: user.id } }),
  ]);
  return {
    profile,
    role: roleRow?.role === "admin" ? "admin" : "user",
  };
}

function serializeMe(profile, role, email, avatarCharacter = DEFAULT_AVATAR_CHARACTER) {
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

export const authService = {
  async register(body) {
    const input = validate(registerSchema, body);
    if (input.password.toLowerCase() === input.email.toLowerCase()) {
      throw errors.validation({ password: "Password tidak boleh sama dengan email." });
    }
    const supabase = getSupabaseAdmin();
    const requireEmailConfirm = process.env.EMAIL_CONFIRM_REQUIRED === "true";

    let authUser = null;
    let authSession = null;

    if (requireEmailConfirm) {
      const { data, error } = await supabase.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
          data: {
            display_name: input.display_name,
            activity_profile: input.activity_profile,
            avatar_character: input.avatar_character,
          },
        },
      });
      if (error) {
        if (error.status === 422 || /already|registered/i.test(error.message)) {
          throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "Email ini sudah terdaftar. Coba masuk atau gunakan email lain.", {});
        }
        if (error.status === 429 || /rate.?limit/i.test(error.code || error.message)) {
          throw new AppError(429, "RATE_LIMITED", "Terlalu banyak percobaan registrasi. Silakan tunggu beberapa saat lalu coba lagi.", {});
        }
        if (error.status === 400 || error.code === "email_address_invalid") {
          throw errors.validation({
            email: "Alamat email tidak valid atau domain tidak didukung (gunakan email selain example.com).",
          });
        }
        logger.error("Supabase auth.signUp failed", {
          status: error.status,
          code: error.code,
          message: error.message,
        });
        throw errors.unavailable();
      }
      if (!data?.user || (Array.isArray(data.user.identities) && data.user.identities.length === 0)) {
        throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "Email ini sudah terdaftar. Coba masuk atau gunakan email lain.", {});
      }
      authUser = data.user;
      authSession = data.session;
    } else {
      // Mode dev/demo (konfirmasi email dimatikan sesuai openapi.yml):
      // Pakai Admin API agar tidak terkena batas 2 email/jam SMTP gratis Supabase.
      const { data, error } = await supabase.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: {
          display_name: input.display_name,
          activity_profile: input.activity_profile,
          avatar_character: input.avatar_character,
        },
      });
      if (error) {
        if (error.status === 422 || /already|registered|exists/i.test(error.message)) {
          throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "Email ini sudah terdaftar. Coba masuk atau gunakan email lain.", {});
        }
        if (error.status === 400 || error.code === "email_address_invalid") {
          throw errors.validation({
            email: "Alamat email tidak valid atau domain tidak didukung.",
          });
        }
        logger.error("Supabase admin.createUser failed", {
          status: error.status,
          code: error.code,
          message: error.message,
        });
        throw errors.unavailable();
      }
      authUser = data.user;

      const signInRes = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      authSession = signInRes.data?.session || null;
    }

    const prisma = getPrisma();
    await prisma.$transaction(async (tx) => {
      await tx.profile.upsert({
        where: { id: authUser.id },
        update: { displayName: input.display_name, activityProfile: input.activity_profile },
        create: {
          id: authUser.id,
          displayName: input.display_name,
          activityProfile: input.activity_profile,
        },
      });
      await tx.userRole.upsert({
        where: { userId: authUser.id },
        update: { role: "user" },
        create: { userId: authUser.id, role: "user" },
      });
      await tx.consentLog.create({
        data: {
          userId: authUser.id,
          consentType: "privacy",
          granted: true,
          version: input.consent_version,
        },
      });
      await tx.profile.update({
        where: { id: authUser.id },
        data: { privacyConsentAt: new Date() },
      });
    });
    await prisma.auditLog.create({
      data: { actorId: authUser.id, action: "auth.register", targetTable: "profiles", targetId: authUser.id },
    });
    const context = await getAuthContext(authUser);
    const emailVerified = Boolean(authUser.email_confirmed_at);
    return {
      user: serializeMe(
        context.profile,
        context.role,
        authUser.email || input.email,
        input.avatar_character,
      ),
      email_verification_required: !emailVerified,
      access_token: authSession?.access_token || null,
      refresh_token: authSession?.refresh_token || null,
      token_type: authSession ? "Bearer" : null,
      expires_in: authSession?.expires_in || null,
      redirect_to: redirectFor(context.profile, context.role, emailVerified),
    };
  },

  async login(body) {
    const input = validate(loginSchema, body);
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (error) throw invalidCredentials();

    const { profile, role } = await getAuthContext(data.user);
    const emailVerified = Boolean(data.user.email_confirmed_at);
    return {
      user: serializeMe(
        profile,
        role,
        data.user.email || input.email,
        data.user.user_metadata?.avatar_character,
      ),
      email_verification_required: !emailVerified,
      access_token: data.session?.access_token || null,
      refresh_token: data.session?.refresh_token || null,
      token_type: "Bearer",
      expires_in: data.session?.expires_in || 3600,
      redirect_to: redirectFor(profile, role, emailVerified),
    };
  },

  async refresh(refreshToken) {
    if (!refreshToken || typeof refreshToken !== "string") {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Sesi Anda sudah berakhir. Silakan login kembali.", {});
    }
    const { data, error } = await createSupabaseUserClient().auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error || !data?.session) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Sesi Anda sudah berakhir. Silakan login kembali.", {});
    }
    return {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_in: data.session.expires_in,
      token_type: "Bearer",
    };
  },

  async logout(auth, refreshToken, accessToken) {
    evictTokenCache(accessToken);
    if (refreshToken) {
      await getSupabaseAdmin().auth.admin.signOut(refreshToken).catch(() => undefined);
    }
    await getPrisma().auditLog.create({
      data: { actorId: auth.userId, action: "auth.logout", metadata: {} },
    });
  },

  async session(auth) {
    const { profile, role } = await getAuthContext({ id: auth.userId });
    return {
      user: serializeMe(profile, role, auth.email, auth.avatarCharacter),
      role,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      refresh_expires_at: null,
      onboarding_required: !profile?.onboardingCompleted,
    };
  },

  async forgotPassword(body) {
    const input = z.object({ email: z.string().email() }).safeParse(body);
    if (input.success) {
      await getSupabaseAdmin().auth.resetPasswordForEmail(input.data.email).catch(() => undefined);
    }
  },

  async resetPassword(body) {
    const input = validate(
      z.object({
        access_token: z.string().min(1),
        new_password: z.string().min(8).max(72),
      }),
      body,
    );
    const supabase = getSupabaseAdmin();
    const { data, error: userError } = await supabase.auth.getUser(input.access_token);
    if (userError || !data.user) {
      throw new AppError(400, "WEAK_PASSWORD", "Tautan reset tidak valid atau sudah kedaluwarsa.", {});
    }
    const { error } = await supabase.auth.admin.updateUserById(data.user.id, {
      password: input.new_password,
    });
    if (error) {
      throw new AppError(400, "WEAK_PASSWORD", "Password minimal 8 karakter dan tidak boleh sama dengan email.", {});
    }
  },
};
