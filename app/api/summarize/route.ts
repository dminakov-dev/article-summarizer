import { AppError, getArticleText, validateUrl } from "@/lib/extract";
import { summarize } from "@/lib/gemini";
import { insertSummary } from "@/lib/supabase";

// Fetch (≤10 s) + Gemini (with one retry) + insert must finish within this limit.
export const maxDuration = 30;
const TIME_BUDGET_MS = 27_000;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const raw =
    typeof body === "object" && body !== null && "url" in body && typeof body.url === "string"
      ? body.url.trim()
      : "";
  if (!raw) {
    return Response.json({ error: "Please provide a URL." }, { status: 400 });
  }
  if (raw.length > 2048) {
    return Response.json({ error: "That URL is too long." }, { status: 400 });
  }

  try {
    const t0 = Date.now();
    const url = (await validateUrl(raw)).toString();
    const text = await getArticleText(url);
    const t1 = Date.now();
    // Leave ~3 s of the 30 s limit for the database insert and the response.
    const summary = await summarize(text, t0 + TIME_BUDGET_MS);
    const t2 = Date.now();
    const saved = await insertSummary(url, summary);
    console.log(
      `summarize ok host=${new URL(url).hostname} chars=${text.length} ` +
        `fetch_ms=${t1 - t0} gemini_ms=${t2 - t1} db_ms=${Date.now() - t2}`,
    );
    return Response.json(
      { id: saved.id, url: saved.url, summary: saved.summary },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof AppError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    console.error("Unexpected error in /api/summarize:", err instanceof Error ? err.name : err);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
