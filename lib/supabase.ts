import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "./extract";

export type Summary = {
  id: number;
  url: string;
  summary: string;
  created_at: string;
};

let client: SupabaseClient | null = null;

/** Server-only client with the secret key. It bypasses RLS, so it must never reach the browser. */
function getClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new AppError("Server is not configured: SUPABASE_URL or SUPABASE_SECRET_KEY is missing.", 500);
  }
  client ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export async function insertSummary(url: string, summary: string): Promise<Summary> {
  const { data, error } = await getClient()
    .from("summaries")
    .insert({ url, summary })
    .select("id, url, summary, created_at")
    .single();
  if (error) {
    console.error("Supabase insert failed:", error.code);
    throw new AppError("Could not save the summary.", 500);
  }
  return data;
}

export async function listSummaries(): Promise<Summary[]> {
  const { data, error } = await getClient()
    .from("summaries")
    .select("id, url, summary, created_at")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Supabase select failed:", error.code);
    throw new AppError("Could not load saved summaries.", 500);
  }
  return data;
}
