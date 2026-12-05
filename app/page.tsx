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
      <p className="lead">Paste a link to an article. The server reads the page and saves a short summary.</p>

      <SummarizeForm />

      <h2>
        Saved summaries <span className="count">· {summaries.length}</span>
      </h2>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {!loadError && summaries.length === 0 && (
        <p className="empty">No summaries yet. Paste a link above to add the first one.</p>
      )}

      <ul className="list">
        {summaries.map((s) => (
          <li key={s.id} className="card">
            <div className="meta">
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" title={s.url}>
                {hostname(s.url)}
              </a>
              <time dateTime={s.created_at}>
                {new Date(s.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC
              </time>
            </div>
            <p className="summary" dir="auto">
              {s.summary}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
