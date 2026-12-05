# Setup log

Every MCP action taken while building this project, one line each.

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
