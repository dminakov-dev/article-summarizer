# Article Summarizer

A small web app: the user pastes an article URL, the server fetches the page, an LLM summarizes it, and the URL and summary are saved to Supabase. The page lists every saved summary, read from the database, so they survive a refresh.

## Stack

- Next.js (App Router, TypeScript), deployed on Vercel (Hobby plan)
- Supabase Postgres (free plan), accessed only from the server
- Gemini API (free tier) through the `@google/genai` SDK
- `cheerio` to extract readable text from fetched HTML
- `@supabase/supabase-js` for the database

Free tiers only. No auth. Minimal styling: plain HTML is fine.

## Architecture

```
Browser (form + list)
   │ POST /api/summarize { url }
   ▼
Route handler on Vercel (Node runtime)
   ├─ validate URL (http/https only, no private or local hosts)
   ├─ fetch page (timeout, size cap, real User-Agent)
   ├─ extract text with cheerio, trim to ~20k chars
   ├─ call Gemini → summary
   └─ insert { url, summary } into Supabase
   ▼
Page (server component, dynamic) reads all rows from Supabase, newest first
```

- State lives only in Supabase Postgres.
- Server: page fetching, LLM call, all database reads and writes, all secrets.
- Client: the form and rendering the list. The browser never talks to Gemini or Supabase directly.

## Files

- `app/page.tsx`: server component. Reads summaries and renders the list. `export const dynamic = "force-dynamic"` so new rows always show.
- `app/summarize-form.tsx`: client component. Posts the URL as JSON to `/api/summarize`, shows loading and error states, calls `router.refresh()` on success.
- `app/api/summarize/route.ts`: the server route described above. Returns `{ id, url, summary }` or `{ error }` with a proper status code.
- `lib/supabase.ts`: server-only Supabase client (`import "server-only"`).
- `lib/gemini.ts`: server-only Gemini call.
- `lib/extract.ts`: URL validation, page fetching and text extraction.

## Database

Table `public.summaries`:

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

Create and change the schema through the Supabase MCP as a migration, not by hand in the dashboard.

## Environment variables

| Name | Where | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | server only | From Google AI Studio |
| `GEMINI_MODEL` | server only | A current Gemini Flash model on the free tier; check the Gemini docs for the exact name |
| `SUPABASE_URL` | server only | Project URL |
| `SUPABASE_SECRET_KEY` | server only | Supabase secret key (formerly `service_role`) |

Locally in `.env.local` (gitignored). On Vercel in the project's environment variables. Keep an `.env.example` with empty values in the repo.

## Hard rules

- No API key ever reaches the browser. No variable holding a secret may use the `NEXT_PUBLIC_` prefix.
- Never print, log or echo the value of a secret, including in terminal output and commit messages.
- Never commit `.env.local` or any file with real keys. Check `git status` and the staged diff before every commit.
- Ask before any destructive action: dropping or truncating tables, deleting Vercel projects or deployments, force-pushing.
- Only free tiers. If something would need a paid plan, stop and say so.
- Keep it small. Do not add auth, a UI library, an ORM or features beyond the task.

## Fetching and LLM limits

- Fetch with `AbortSignal.timeout(10_000)` and a normal browser User-Agent.
- Accept only `text/html` responses; cap the body at about 2 MB.
- Strip `script`, `style`, `nav`, `footer`, `header` and `aside` before taking text; collapse whitespace; trim to about 20,000 characters.
- Prompt: a summary of 5 to 7 sentences in the article's language, facts only, no preamble.
- On a Gemini 429 or 5xx, retry once after a short pause, then return a clear error.
- Set `export const maxDuration = 30` on the route.

## MCP usage

- Supabase MCP: create the project table, apply migrations, check RLS and run read-only checks.
- Vercel MCP: link and inspect the project, deployments and build logs. If the MCP cannot do a step (for example setting env vars), use the `vercel` CLI and note it.
- Record every MCP action, one line each, in `docs/SETUP_LOG.md` (date, tool, what it did). This log goes into the README and the application email.

## Done means

1. A public Vercel URL where pasting a URL produces a summary.
2. The summary appears in the list and is still there after a refresh.
3. No secrets in the client bundle, page source, network responses or git history.
4. README with: what it is, the architecture diagram above, data flow, how to run locally, how MCP was used, and what would change at 100x traffic (cache by URL with a unique index, a queue and background worker instead of waiting in the request, rate limiting and retries, pagination, SSRF and size protection, logging and metrics).
