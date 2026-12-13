# MCP_INVENTORY — Phase 00.1

Audit date: 2026-12-13

## 0. Host configuration

| Item | Value |
| --- | --- |
| MCP client | Cline 4.1.28 (VS Code, `saoudrizwan.claude-dev-4.1.28`) |
| Config file | `%USERPROFILE%\.cline\data\settings\cline_mcp_settings.json` |
| Backup (pre-change) | `%USERPROFILE%\.cline\data\settings\cline_mcp_settings.json.bak-phase001` (22 bytes, `{"mcpServers": {}}`) |
| Original state | **zero** MCP servers configured |
| Supported transports (verified in `dist\extension.js`) | `stdio`, `sse`, `streamableHttp` / `streamable-http` |
| Auto-approval policy | `autoApprove: []` on every server — **no unrestricted automatic tool approvals** |

## 1. Context7 MCP — INSTALLED & CONNECTION VERIFIED

| Field | Value |
| --- | --- |
| Name | `context7` |
| Official source | https://github.com/upstash/context7 (MIT, 66k★, actively maintained) |
| Transport | `streamableHttp` (remote, hosted — no local process) |
| Endpoint | `https://mcp.context7.com/mcp` |
| Authentication | **None required**. Optional API key only raises rate limits / unlocks private repos (dashboard: context7.com/dashboard) |
| Tools | `resolve-library-id`, `query-docs` |
| Connection status | **VERIFIED** — JSON-RPC `initialize` over HTTPS returned `serverInfo: {name: "Context7", version: "4.9.9"}`, capabilities `tools/prompts/resources` (+ `io.modelcontextprotocol/skills` extension) |
| Cline registration | Written to `cline_mcp_settings.json`, validated as parseable JSON, `context7` present |
| Tool invocation by the model | **PASS** — `resolve-library-id` and `query-docs` were invoked by DeepSeek and returned real upstream docs (Expo Router modals, Drizzle + expo-sqlite). Full evidence: `PHASE_00_1_REPORT.md` §5a |
| Timeout tuning | Initial `60` s was insufficient for one `resolve-library-id` call → raised to `180` s |

Probe used (read-only, reproducible):

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"cline-probe","version":"1.0"}}}'
Invoke-WebRequest -Uri 'https://mcp.context7.com/mcp' -Method Post -Body $body `
  -ContentType 'application/json' -Headers @{ 'Accept' = 'application/json, text/event-stream' } -UseBasicParsing
```

Documentation lookups **executed and verified** for: Expo (`/expo/expo`), React Native
(`/react/react-native`), Expo Router (via `/expo/expo`), Expo SQLite (via
`/websites/expo_dev_versions` — no dedicated library entry exists), Drizzle ORM
(`/drizzle-team/drizzle-orm-docs`), Zustand (`/pmndrs/zustand`), TanStack Query (`/tanstack/query`),
Supabase (`/supabase/supabase`).

## 2. Expo MCP — EVALUATED, NOT ENABLED

| Field | Value |
| --- | --- |
| Official docs | https://docs.expo.dev/eas/ai/mcp/ (last updated 2026-12-09) |
| Source of config | https://github.com/expo/skills → `plugins/expo/.mcp.json` |
| Transport | `http` (streamable HTTP, remote) |
| Endpoint | `https://mcp.expo.dev/mcp` |
| Config (verbatim upstream) | `{"expo": {"type": "http", "url": "https://mcp.expo.dev/mcp"}}` |
| Join-ability | Cline supports `streamableHttp` → **protocol-compatible** |
| Authentication | **Required** — Expo account sign-in (OAuth). Server capabilities also need a linked EAS project; several tools target paid EAS services |
| Subscription | Free for docs/`npx expo install` guidance; build/TestFlight/Observe tools rely on paid EAS tiers |
| Local capabilities | Need `expo-mcp` in project deps + a running dev server; iOS automation is macOS-only |
| Status | **NOT installed** — cannot be authorised without interactive Expo login; no paid resource was created |
| Fallback in effect | Context7 + official Expo documentation + the 13 installed Expo skills |

To enable later (after `npx expo login`, user-approved), add to `cline_mcp_settings.json`:

```json
"expo": { "type": "streamableHttp", "url": "https://mcp.expo.dev/mcp", "disabled": false, "autoApprove": [] }
```

## 3. Supabase MCP — EVALUATED, NOT ENABLED

- Official source: `supabase-js` ecosystem / Supabase MCP server (documented in the installed
  `supabase` skill: "Using the Supabase CLI or MCP server").
- Requires a **Supabase Personal Access Token** and a project ref; read-only vs read-write scopes
  must be chosen explicitly.
- **Not installed** in this phase: no Supabase project exists yet, and creating/linking a project
  (or authorising write access) is out of scope for Phase 00.1.
- Least-privilege rule for later: start read-only, never `service_role`, never production.

## 4. GitHub MCP — EVALUATED, NOT ENABLED

- Value: issue/PR automation for the later GitHub Actions + PR workflows.
- Requires a fine-grained PAT scoped to a single repository; org-wide or admin scopes are rejected.
- **Not installed** — no Git remote/repository exists yet (workspace is not a git repo), so there is
  nothing to scope a token to. Deferred to Phase 01.

## 5. React Native debugging MCP — NO OFFICIAL SERVER

- No official Meta/React Native "debugging MCP server" was found in official documentation.
- The closest official capability is Expo MCP's *local* automation tools (`automation_tap`,
  `automation_find_view`, screenshot) which require `expo-mcp` + a running dev server.
- Status: **not available / not installed**. React Native DevTools + Metro remain the debugging path.

## 6. Security posture

| Rule | Status |
| --- | --- |
| Existing MCP config backed up before change | PASS |
| Unrelated MCP servers preserved | PASS (none existed; nothing overwritten) |
| Secrets/tokens in docs or source control | NONE — no MCP API key was required or stored |
| Least-privilege permissions | PASS — single remote read-only docs server, `autoApprove: []` |
| Production access authorised | NONE |
| Unverified installs reported as success | NONE — Expo/Supabase/GitHub MCP are explicitly marked NOT enabled |
