import { AppError, getArticleText, validateUrl } from "@/lib/extract";
import { summarize } from "@/lib/gemini";
import { insertSummary } from "@/lib/supabase";

// Fetch (≤10 s) + Gemini (with one retry) + insert must finish within this limit.
export const maxDuration = 30;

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
    const url = (await validateUrl(raw)).toString();
    const text = await getArticleText(url);
    const summary = await summarize(text);
    const saved = await insertSummary(url, summary);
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
