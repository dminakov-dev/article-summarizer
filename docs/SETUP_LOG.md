# Setup log

Every MCP and CLI action taken while building this project, one line each.

| Date | Tool | What it did |
| --- | --- | --- |
| 2026-12-04 | Claude Code CLI (`claude mcp add`) | Registered the Supabase MCP server (`https://mcp.supabase.com/mcp`) and signed in with OAuth |
| 2026-12-04 | Claude Code CLI (`claude mcp add`) | Registered the Vercel MCP server (`https://mcp.vercel.com`) and signed in with OAuth |
| 2026-12-04 | Supabase MCP `list_projects` | Read-only check that the connection works; no projects existed yet |
| 2026-12-05 | Supabase MCP `list_organizations`, `get_organization` | Found the single organization and confirmed it is on the Free plan |
| 2026-12-05 | Supabase MCP `create_project` | Created project `article-summarizer` in us-east-1 (Free plan, $0), next to Vercel's default region |
| 2026-12-05 | Supabase MCP `apply_migration` | Applied migration `create_summaries`: table `public.summaries` with RLS enabled and no policies |
| 2026-12-05 | Supabase MCP `execute_sql` (read-only) | Verified RLS is on, 0 policies, and the column types match the spec |
| 2026-12-05 | Supabase MCP `list_migrations`, `get_advisors` | Confirmed the migration is recorded; the only security notice is the expected "RLS enabled, no policy" |
| 2026-12-05 | Supabase MCP `execute_sql` (read-only) | Looked up which URLs were behind slow requests while profiling Gemini latency |
| 2026-12-05 | Supabase MCP `execute_sql` (as role `anon`, rolled back) | Security check: the public role sees 0 of 8 rows and its insert fails with "new row violates row-level security policy" |
| 2026-12-05 | Vercel MCP `list_teams`, `list_projects` | Found the personal team and confirmed no project existed yet (plan checked as Hobby via `vercel api`) |
| 2026-12-05 | Vercel MCP `create_project` | Created project `article-summarizer` (framework Next.js, functions in `iad1` next to the Supabase database) |
| 2026-12-05 | Vercel CLI `vercel link` | Linked the local folder to the project (CLI step: linking a working directory is not an MCP operation) |
| 2026-12-05 | Vercel CLI `vercel env add` | Set `GEMINI_API_KEY` and `SUPABASE_SECRET_KEY` (Sensitive) and `GEMINI_MODEL`, `SUPABASE_URL` for production and preview, piped from `.env.local` so values were never printed |
| 2026-12-05 | Vercel MCP `filter_project_envs` | Verified all 8 env entries exist, secrets stored as write-only Sensitive, values not decrypted |
| 2026-12-05 | Vercel CLI `vercel deploy --prod` | Built and deployed to production (deploying local files is a CLI step) |
| 2026-12-05 | Vercel MCP `list_deployments`, `list_deployment_events` | Confirmed the deployment is READY and read the build log: compiled in 8.6 s, both routes dynamic |
| 2026-12-05 | Vercel MCP `get_runtime_logs`, `get_runtime_errors` | Read the production request log (fetch 0.5 s, Gemini 7.3 s, DB 0.13 s) and confirmed no runtime errors |
| 2026-12-05 | Vercel MCP `list_deployments`, `get_deployment` | Confirmed production still ran the latest app code, then verified the redeploy with the public-feed notice is READY in `iad1` and aliased to the production URL |
| 2026-12-05 | Supabase MCP `execute_sql` | Cleaned the demo feed: deleted 6 rows (duplicates and test entries) with `delete ... where id in (...) returning`, after listing them for approval; 5 rows kept |
| 2026-12-05 | Supabase MCP `execute_sql` (read-only) | Verified the feed now holds 6 varied entries (Wikipedia in English and Russian, Gutenberg, one science news story added through the production form) |
| 2026-12-05 | Supabase MCP `execute_sql` | Deleted the Gutenberg row (id 6) with `delete ... returning`: a book page yields only its preface within the 20k-character limit |
| 2026-12-05 | `vercel deploy --prod` (CLI), Vercel MCP `get_deployment` | Redeployed after the docs edits and confirmed the production deployment is READY in `iad1` and built from the same commit as GitHub `main` |
