import crypto from "node:crypto";
import { errors } from "../lib/errors.js";
import { getPrisma } from "../lib/prisma.js";
import { getSupabaseAdmin } from "../lib/supabaseAdmin.js";
import { resolveAvatarCharacter } from "../types/enums.js";

const TOKEN_CACHE_TTL_MS = 30 * 1000;
const TOKEN_CACHE_MAX_SIZE = 500;

/** @type {Map<string, { id: string, email: string, expiresAt: number }>} */
const tokenUserCache = new Map();

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getCachedUser(token) {
  const key = hashToken(token);
  const entry = tokenUserCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    tokenUserCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedUser(token, user) {
  if (tokenUserCache.size >= TOKEN_CACHE_MAX_SIZE) {
    const now = Date.now();
    for (const [k, v] of tokenUserCache.entries()) {
      if (now >= v.expiresAt) tokenUserCache.delete(k);
    }
    if (tokenUserCache.size >= TOKEN_CACHE_MAX_SIZE) {
      const oldestKey = tokenUserCache.keys().next().value;
      if (oldestKey) tokenUserCache.delete(oldestKey);
    }
  }
  tokenUserCache.set(hashToken(token), {
    id: user.id,
    email: user.email || "",
    avatarCharacter: resolveAvatarCharacter(user.avatarCharacter),
    expiresAt: Date.now() + TOKEN_CACHE_TTL_MS,
  });
}

export function evictTokenCache(token) {
  if (!token || typeof token !== "string") return;
  tokenUserCache.delete(hashToken(token));
}

export function evictUserTokenCache(userId) {
  if (!userId) return;
  for (const [k, v] of tokenUserCache.entries()) {
    if (v.id === userId) tokenUserCache.delete(k);
  }
}

export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) throw errors.unauthenticated();

    let authUser = getCachedUser(token);
    if (!authUser) {
      const { data, error } = await getSupabaseAdmin().auth.getUser(token);
      if (error || !data?.user) throw errors.unauthenticated();
      authUser = {
        id: data.user.id,
        email: data.user.email || "",
        avatarCharacter: resolveAvatarCharacter(
          data.user.user_metadata?.avatar_character
        ),
      };
      setCachedUser(token, authUser);
    }

    const prisma = getPrisma();
    const profile = await prisma.profile.findUnique({
      where: { id: authUser.id },
      select: {
        onboardingCompleted: true,
        userRole: { select: { role: true } },
      },
    });

    req.auth = {
      userId: authUser.id,
      role: profile?.userRole?.role === "admin" ? "admin" : "user",
      email: authUser.email,
      avatarCharacter: resolveAvatarCharacter(authUser.avatarCharacter),
      onboardingCompleted: profile?.onboardingCompleted || false,
    };
    next();
  } catch (error) {
    next(error);
  }
}
