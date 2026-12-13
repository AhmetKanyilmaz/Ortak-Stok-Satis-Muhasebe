# ENVIRONMENT_REPORT — Phase 00.1

Audit date: 2026-12-13
Auditor: Cline (DeepSeek via OpenAI-compatible provider)
Scope: read-only audit of the local AI development environment. No application code, no
schema, no business features were created in this phase.

## 1. Operating system & shell

| Item | Value | Status |
| --- | --- | --- |
| OS | Microsoft Windows 10 Pro | OK |
| Build | 10.0.19045 | OK |
| Architecture | AMD64 (x64) | OK |
| Shell | Windows PowerShell 5.1.19041.6456 | OK (5.1 only; no PowerShell 7 detected in this session) |
| Workspace | `C:\Users\Ahmet Emirhan\Desktop\barkod` | OK — empty at audit start; **git repository initialised** at the end of the phase with the baseline commit |

> Note: the workspace was not a Git repository and contained zero files before this phase.
> `git status` returned `fatal: not a git repository`.

## 2. Toolchain versions (measured, not assumed)

| Tool | Version | Notes |
| --- | --- | --- |
| Git | `2.49.0.windows.1` | OK |
| Node.js | `v22.20.0` | OK — satisfies Expo SDK 54+ (Node 20+) and React Native 0.7x+ requirement |
| npm | `10.9.3` | OK |
| npx | `10.9.3` | OK |
| pnpm | `12.5.1` | OK — pnpm/workspace strategy viable |
| Docker | `29.8.0` (build 88096ef) | OK |
| EAS CLI | **not installed** | Expected — use `npx eas-cli`, no global install performed |
| adb | **not on PATH** | Binary exists at `%LOCALAPPDATA%\Android\Sdk\platform-tools`; PATH entry missing (non-blocking, deferred) |

## 3. IDE / agent host

| Item | Value |
| --- | --- |
| IDE | Visual Studio Code |
| Cline extension | `saoudrizwan.claude-dev-4.1.28` |
| Extension path | `%USERPROFILE%\.vscode\extensions\saoudrizwan.claude-dev-4.1.28` |
| Cline data root | `%USERPROFILE%\.cline\data` (`db`, `sessions`, `settings`, `workspaces`) |
| Global settings | `%USERPROFILE%\.cline\data\settings\global-settings.json` |
| MCP settings | `%USERPROFILE%\.cline\data\settings\cline_mcp_settings.json` |
| Provider config | `%USERPROFILE%\.cline\data\settings\providers.json` → key `openai-compatible` (DeepSeek) |
| Secrets | `%USERPROFILE%\.cline\data\settings\secrets.json` — **not read, not printed, not copied** |

### Skill discovery directories (verified from the installed extension bundle)

`Select-String` over `dist\extension.js` returned the literals `.agents/skills`,
`.cline/skills`, `SKILL.md` and `SkillsDir`. Combined with empirical evidence:

- Global skills root (proven active): `%USERPROFILE%\.agents\skills`
- Project skills root (selected by the Skills CLI for agent `Cline`): `<workspace>\.agents\skills`
- Secondary literal supported by the bundle: `.cline\skills`

Empirical proof of the global root: the pre-existing `context7-mcp` skill lives in
`%USERPROFILE%\.agents\skills\context7-mcp\SKILL.md` and was discoverable and invocable in
this session.

## 4. Android / Java

| Item | Value | Status |
| --- | --- | --- |
| Java | OpenJDK `21.0.11` LTS (Microsoft build 21.0.11+10-LTS) | OK for AGP 8.x / RN 0.76+ |
| JAVA_HOME | `C:\Program Files\Microsoft\jdk-21.0.11.10-hotspot\` | Set |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk` | Present |
| SDK packages | `platform-tools`, `build-tools`, `platforms`, `emulator`, `ndk`, `cmake`, `system-images`, `extras`, `licenses` | OK |
| Platforms | `android-29`, `android-34`, `android-35`, `android-35-ext14`, `android-35-ext15`, `android-36`, `android-Baklava` | OK (SDK 36 available) |
| Build-tools | `34.0.0`, `35.0.0`, `35.0.1`, `36.0.0` | OK |
| Emulator | `emulator.exe` present, 2 AVDs defined | OK |
| ANDROID_HOME / ANDROID_SDK_ROOT | not set as environment variables | Gap — Expo/RN resolve the default SDK location, so non-blocking |

## 5. Pre-existing user configuration (preserved)

| Item | State | Action taken |
| --- | --- | --- |
| `cline_mcp_settings.json` | `{"mcpServers": {}}` (22 bytes) | Backed up to `cline_mcp_settings.json.bak-phase001`, then Context7 added |
| `providers.json` / `models.json` / `global-settings.json` | untouched | none |
| Global skill `context7-mcp` | present, clean (markdown only) | left in place, unchanged |
| `%USERPROFILE%\.agents\skills\superpowers` | **junction** → `%USERPROFILE%\.codex\superpowers\skills` (Codex install) | left in place, unchanged |

## 6. Findings / gaps

1. `superpowers` global junction points at a *container* directory (`...\superpowers\skills`),
   not at an individual skill. Cline cannot discover the 15 workflows through it — this is why
   the workflows had to be installed individually into the project scope.
2. `adb` and `eas` are not on PATH; `ANDROID_HOME` is unset. All three are optional for
   Phase 00.1 but must be addressed before Phase 01 device/emulator work.
3. PowerShell 5.1 is the only shell; no `pwsh` 7 available for scripted CI helpers.
4. `pnpm 12.5.1` is unusually far ahead of the npm `10.9.3` pairing — pin the pnpm version in
   the repo (`packageManager` field) when the monorepo is scaffolded to avoid version drift.
5. No Flutter/Dart toolchain was found or introduced. No Flutter/Dart dependency exists.
