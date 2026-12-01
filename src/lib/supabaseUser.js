import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

export function createSupabaseUserClient(accessToken) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("SUPABASE_URL dan SUPABASE_ANON_KEY wajib diisi.");
  }
  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (accessToken) client.realtime.setAuth(accessToken);
  return client;
}
