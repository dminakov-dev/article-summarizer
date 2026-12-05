# Article Summarizer

Paste a link to an article: the server fetches the page, Gemini writes a 5–7 sentence summary in the article's language, and the URL and summary are saved to Supabase. The page lists every saved summary, newest first, read from the database, so they survive a refresh.

**Live:** https://article-summarizer-roan.vercel.app

Stack: Next.js 16 (App Router, TypeScript) on Vercel Hobby · Supabase Postgres (Free) · Gemini API free tier via `@google/genai` · `cheerio` for text extraction · plain CSS, no UI library. No auth.

## Architecture

```
Browser (form + list)
   │ POST /api/summarize { url }
   ▼
Route handler on Vercel (Node runtime, iad1, maxDuration 30 s)
   ├─ validate URL (http/https only, no private or local hosts, DNS checked)
   ├─ fetch page (10 s timeout, 2 MB cap, text/html only, real User-Agent)
   ├─ extract text with cheerio, trim to ~20k chars
   ├─ call Gemini → summary (10 s per attempt, one retry, 27 s total budget)
   └─ insert { url, summary } into Supabase
   ▼
Page (server component, dynamic) reads all rows from Supabase, newest first
```

- **State** lives only in Supabase Postgres (`public.summaries`).
- **Server**: page fetching, the LLM call, every database read and write, all secrets.
- **Client**: the form and rendering the list. The browser never talks to Gemini or Supabase directly.

## Data flow

1. The user pastes a URL. `app/summarize-form.tsx` (the only client component) sends `POST /api/summarize` with `{ "url": "..." }`.
2. `app/api/summarize/route.ts` checks the body, then `lib/extract.ts`:
   - parses the URL and rejects anything that is not `http`/`https` or carries credentials;
   - resolves the hostname and rejects loopback, private, link-local (cloud metadata) and other reserved IPs;
   - fetches with redirects handled by hand, re-validating every hop, so a public URL cannot redirect into a private network;
   - rejects non-HTML and bodies over 2 MB (counted while streaming);
   - strips `script`, `style`, `nav`, `footer`, `header`, `aside`, collapses whitespace and keeps the first 20,000 characters.
3. `lib/gemini.ts` asks the model for 5–7 sentences in the article's language, facts only, no preamble, and treats the article text as untrusted data (a basic prompt-injection guard). Thinking is set to `LOW`: it cut a call from ~33 s to ~3 s.
4. `lib/supabase.ts` inserts the row with the secret key. The route returns `201 { id, url, summary }`, or `{ error }` with a meaningful status (400 bad input, 413 too large, 415 not HTML, 422 no readable text, 502/503/504 upstream problems).
5. The form calls `router.refresh()`. `app/page.tsx` (`dynamic = "force-dynamic"`) re-reads all rows on the server and the new summary appears at the top.

## Files

| Path | Role |
| --- | --- |
| `app/page.tsx` | Server component: reads summaries and renders the list |
| `app/summarize-form.tsx` | Client component: form, loading and error states |
| `app/api/summarize/route.ts` | The API route described above |
| `lib/extract.ts` | URL validation (SSRF), fetching, text extraction, `AppError` |
| `lib/gemini.ts` | Gemini call with timeouts, retry and timing logs |
| `lib/supabase.ts` | Server-only Supabase client and queries |
| `supabase/migrations/` | Copy of the schema migration applied through the Supabase MCP |
| `docs/SETUP_LOG.md` | Every MCP and CLI action, one line each |

## Database

```sql
create table public.summaries (
  id bigint generated always as identity primary key,
  url text not null,
  summary text not null,
  created_at timestamptz not null default now()
);
alter table public.summaries enable row level security;
-- No public policies: only the server, using the secret key, can read or write.
```

RLS is on with no policies, so the public (`anon`) role sees zero rows and cannot insert. This was checked by running SQL as `anon`.

## Run locally

Requirements: Node.js 22+ (developed on 26), a Supabase project with the table above, and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/dminakov-dev/article-summarizer.git
cd article-summarizer
npm install
cp .env.example .env.local   # then fill in the four values
npm run dev                  # http://localhost:3000
```

| Variable | Notes |
| --- | --- |
| `GEMINI_API_KEY` | From Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.8-flash` (free tier). `gemini-3.5-flash-lite` has a larger free daily quota |
| `SUPABASE_URL` | Project URL, from Project Settings → Data API |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_…`), from Project Settings → API Keys |

All four are server-only. None uses the `NEXT_PUBLIC_` prefix, so Next.js never puts them in the browser bundle.

Other commands: `npm run build` (production build and type check), `npm run lint`.

## How MCP was used

The whole project was built with Claude Code, using the Supabase and Vercel MCP servers instead of clicking through dashboards. Every action is logged in [`docs/SETUP_LOG.md`](docs/SETUP_LOG.md). Summary:

**Supabase MCP**
- Checked the organization is on the Free plan, created the project in `us-east-1`, and applied the `create_summaries` migration (`apply_migration`). The schema was never edited by hand.
- Verified RLS is on with zero policies and the columns match the spec. Read the security advisors: the only notice was the expected "RLS enabled, no policy".
- Security test: ran `insert` and `select` as the `anon` role inside a rolled-back transaction. The role saw 0 of 8 rows and the insert failed with "new row violates row-level security policy".
- While debugging slow requests, matched log timings to rows to find which URLs were slow.

**Vercel MCP**
- Checked the team and plan, and created the project (Next.js, functions in `iad1` next to the database).
- Verified the environment variables exist and that secrets are stored as write-only Sensitive, without decrypting them.
- After deploying, confirmed the deployment was `READY`, read the build log, and read production runtime logs and errors. The logs showed the time split for a real request: fetch 0.5 s, Gemini 7.3 s, DB 0.13 s.

**Where the CLI filled gaps** (the MCP has no operation for these): `vercel link` to connect the local folder, `vercel env add` to set variables (values piped from `.env.local` so they were never printed), and `vercel deploy --prod` to upload and build the local files.

**What MCP-driven debugging found.** Timing logs showed the latency was entirely in the Gemini call: 3 s to 60 s on the free tier, sometimes a 503 "high demand". That led to two fixes: `thinkingLevel: LOW`, and a 10 s abort per attempt with one retry inside a 27 s budget. A stuck call now costs about 10 s instead of breaking the 30 s function limit.

## Security

- No secret reaches the browser. The modules that read secrets start with `import "server-only"`, so importing them into a client component fails the build. This was tested on purpose. The built client bundle contains neither key values nor variable names.
- `.env.local` is gitignored. Git history was scanned for real key values and common key patterns, and none were found.
- Logs record status codes, timings and error names only, never messages that could echo request data.
- SSRF protection as described in the data flow: scheme check, DNS-based private-IP check, re-validated redirects, timeout and size cap.

## Known limitations

- **Public demo.** There is no authentication, so all summaries are shared: every visitor sees every saved URL and summary. Do not submit private links (internal documents, URLs with tokens). The database itself stays locked: RLS has no policies, so only the server can read or write it. Per-user lists would need either auth or an anonymous visitor cookie stored with each row.
- **Bot protection.** Some sites sit behind bot protection (for example Cloudflare challenges on pravda.com.ua). Such a page may work one moment and return HTTP 403 the next, especially from data-centre IPs like Vercel's. The app shows the 403 to the user and saves nothing.
- **Free-tier LLM.** Gemini free-tier latency varies (usually 3–8 s, sometimes much longer) and the daily quota is small (about 20 requests for `gemini-3.8-flash`). A quota error is shown as "over its free-tier rate limit".
- **Plain fetch, no JavaScript.** Pages that render their text with client-side JavaScript yield little or no text, and the app answers "Could not find enough readable text".
- **No dedup and no pagination.** The same URL can be summarized twice, and the page loads every row.
- **URLs are not normalized** (e.g. `#fragments`), so the same article can be saved twice.
- **Long pages:** only the first ~20k characters are summarized, so a book page may yield its preface.

## What would change at 100x traffic

- **Cache by URL.** Normalize the URL and add a unique index on it. Return the stored summary when it exists, and refresh it only when it is older than a set age. Most of the cost and latency disappears for popular links.
- **Queue and background worker.** Insert a `pending` row and return its id right away. A worker (Vercel Queues, or a Postgres job table) fetches and summarizes, and the page polls or subscribes for the result. The request no longer waits up to 27 s, and the 30 s function limit stops mattering.
- **Rate limiting and retries.** Per-IP and global limits at the edge (Vercel Firewall rules) protect the LLM quota. In the worker: retries with exponential backoff and jitter on 429/5xx, a circuit breaker, a dead-letter state for jobs that keep failing, and a paid Gemini tier or a fallback model behind a gateway.
- **Pagination.** Cursor-based (`created_at`, `id`) with an index, instead of loading every row. Optionally cache the first page for a few seconds.
- **SSRF and size protection, hardened.** Pin the resolved IP for the connection itself, so DNS rebinding between the check and the connect is not possible. Fetch from an isolated egress proxy with an allowlist of ports. Keep strict timeouts and size caps, and limit concurrent fetches per host.
- **Logging and metrics.** Structured logs with a request id. Metrics for fetch, LLM and DB latency, error rate by type, cache hit rate, queue depth and LLM tokens per day, with alerts on error rate and quota. The timing logs already in the route are the starting point.
- **Abuse and content.** A bot check on the form, a domain blocklist, and moderation or reporting for a public feed.
