import { getSupabaseAdmin } from "../lib/supabaseAdmin.js";
import { getPrisma } from "../lib/prisma.js";
import { errors } from "../lib/errors.js";

export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) throw errors.unauthenticated();

    const { data, error } = await getSupabaseAdmin().auth.getUser(token);
    if (error || !data?.user) throw errors.unauthenticated();

    const prisma = getPrisma();
    const [profile, roleRow] = await Promise.all([
      prisma.profile.findUnique({ where: { id: data.user.id } }),
      prisma.userRole.findUnique({ where: { userId: data.user.id } }),
    ]);

    req.auth = {
      userId: data.user.id,
      role: roleRow?.role === "admin" ? "admin" : "user",
      email: data.user.email || "",
      onboardingCompleted: profile?.onboardingCompleted || false,
    };
    next();
  } catch (error) {
    next(error);
  }
}
