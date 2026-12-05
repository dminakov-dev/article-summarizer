import { listSummaries, type Summary } from "@/lib/supabase";
import SummarizeForm from "./summarize-form";

// Read from the database on every request so new rows always show.
export const dynamic = "force-dynamic";

export default async function Home() {
  let summaries: Summary[] = [];
  let loadError = "";
  try {
    summaries = await listSummaries();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load saved summaries.";
  }

  return (
    <main>
      <h1>Article Summarizer</h1>
      <p>Paste a link to an article. The server reads the page and saves a short summary.</p>

      <SummarizeForm />

      <h2>Saved summaries ({summaries.length})</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {!loadError && summaries.length === 0 && <p>No summaries yet.</p>}

      {summaries.map((s) => (
        <article key={s.id}>
          <h3>
            <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">
              {s.url}
            </a>
          </h3>
          <p>
            <small>
              <time dateTime={s.created_at}>
                {new Date(s.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC
              </time>
            </small>
          </p>
          <p dir="auto">{s.summary}</p>
          <hr />
        </article>
      ))}
    </main>
  );
}
