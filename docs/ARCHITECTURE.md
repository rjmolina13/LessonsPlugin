# LessonsPlugin — Technical Architecture & Design Reference

This document captures the technical architecture, cross-IDE compatibility contracts, cross-OS path and runtime engineering, and knowledge-base schemas underlying **`LessonsPlugin`**. All paths are expressed portably relative to `<REPO_ROOT>`, `<HOME>`, and `<Documents>`.

---

## 1. System Architecture

`LessonsPlugin` uses a **Single Source of Truth (SSOT)** architecture combined with **progressive disclosure**:

```mermaid
flowchart TB
    subgraph Source["Single Source of Truth (<REPO_ROOT>)"]
        Rule["rules/AGENTS.md\n(Lean Always-On Contract)"]
        Skill["skills/guides/\n(SKILL.md + resources/ + scripts/)"]
        Paths["skills/guides/scripts/paths.mjs"]
        Indexer["skills/guides/scripts/rebuild_index.mjs"]
        Hook["skills/guides/scripts/session_start_index.mjs"]
        Installer["scripts/install.mjs"]
    end

    Rule & Skill & Hook --> Native["Native Harnesses\nAntigravity · Claude Code · Gemini CLI"]
    Skill --> Registry["Agent Skills Registry\nnpx skills add rjmolina13/LessonsPlugin"]
    Rule & Skill & Installer --> Adapters["20 AI IDE / CLI Adapters\nCursor · Windsurf · Copilot · Kiro · Trae · Zed\nJunie · Cline · Roo · Kilo · Continue · Amazon Q\nAugment · Codex · OpenCode · Goose · Aider"]

    Paths --> KB["<Documents>/Lessons/\nINDEX.md + _templates/ + <topic-slug>/*.md"]
    Indexer --> KB
    Native & Registry & Adapters --> KB
```

### Progressive Disclosure Loop
1. **Layer 1 — Always-On Trigger (`rules/AGENTS.md`, ~1.7 KB):** Minimal behavioral contract (check index before non-trivial work, capture reusable milestones afterward, enforce precedence, dual readability, and secret redaction).
2. **Layer 2 — Startup Index Injection (`session_start_index.mjs`):** Fires once on `SessionStart` and injects `<Documents>/Lessons/INDEX.md` (capped at `5,000` chars). Zero extra tool calls are spent discovering available guides.
3. **Layer 3 — On-Demand Playbook & Guides (`skills/guides/SKILL.md` + `<topic-slug>/*.md`):** Full authoring rules load only when saving/searching/auditing; individual guide `.md` files load only when their topic matches the active task.

---

## 2. Core Design Decisions & Rationale

### A. Self-Contained Global Plugin (Option B)
- **Antigravity 24 KB per-file rule limit:** Standalone global rule files truncate silently above `24,000` bytes. Shipping `rules/AGENTS.md` (~1.7 KB) inside `<HOME>/.gemini/config/plugins/lessons-plugin/` keeps the user's global `AGENTS.md` untouched and avoids truncation.
- **No duplicate `rules/GEMINI.md`:** Antigravity injects every file in a plugin's `rules/` directory; shipping only `rules/AGENTS.md` prevents double injection.
- **Isolated `hooks.json`:** Antigravity merges plugin-root `hooks.json` with `<HOME>/.gemini/config/hooks.json` automatically. Keeping the `SessionStart` hook inside the plugin prevents third-party tools (e.g., `agentmemory connect`) from overwriting it.
- **Single on/off toggle:** Disabling `lessons-plugin` cleanly disables rule, skill, and hook together.

### B. Complementary Coexistence With Episodic Memory
- **Episodic memory (`agentmemory`, IDE auto-memory):** Stores machine-facing session traces, tool observations, short facts, and confidence-weighted behavioral corrections (e.g., `/lesson`).
- **Evergreen guides (`<Documents>/Lessons/` + `/guides`):** Stores curated, durable, human- and AI-readable Markdown guides organized by reusable topic—browseable directly in VS Code, Obsidian, GitHub, or any editor, and portable across every AI tool and OS.

### C. Precedence & Style Carve-Outs
- **Strict Precedence:** `Current user instruction > Active workspace code, lockfiles & configs > Active global/project rules > <Documents>/Lessons/ guides`. When live workspace truth contradicts an older guide, follow live truth and update the stale guide.
- **Prose Carve-Out:** Users may run terse chat styles (such as `caveman lite`). Both `rules/AGENTS.md` and `skills/guides/SKILL.md` explicitly override terse chat modes *inside* guide `.md` files so every saved guide remains clear, complete, natural prose for human readers.

### D. Zero-Dependency Node.js ESM (`.mjs`) Over `python3`
- **Windows hook reliability:** Antigravity and Claude Code execute hooks via `sh -c` on Unix and `cmd /c` on Windows. `python3` routinely fails or triggers the Windows Microsoft Store execution-alias stub, whereas `python` is frequently missing on Linux/macOS.
- **Universal binary:** `node` has the exact same executable name across Windows, macOS, Linux, and WSL, ships in every modern AI IDE ecosystem, parses JSON natively (no `jq`/`sed`), normalizes `\r\n` cleanly, and includes a built-in test runner (`node:test`) with zero `npm install`.

---

## 3. Cross-OS Engineering Specification (`skills/guides/scripts/paths.mjs`)

### `<Documents>/Lessons` Resolution Priority
1. `--root <path>` CLI argument
2. `LESSONS_DIR` environment variable (supports `~` and `$HOME` expansion; recommended for custom vaults, synced cloud folders, or sharing Windows paths inside WSL via `/mnt/c/Users/<user>/Documents/Lessons`)
3. **Linux:** Parses `XDG_DOCUMENTS_DIR` from `$XDG_CONFIG_HOME/user-dirs.dirs` (default `<HOME>/.config/user-dirs.dirs`) to honor localized desktop folders, falling back to `<HOME>/Documents`
4. **Windows (`win32`):**
   - Prefers `%USERPROFILE%\Documents` if `Documents\Lessons` already exists there.
   - Scans `%OneDrive%`, `%OneDriveCommercial%`, `%OneDriveConsumer%`, and `OneDrive*` folders in `%USERPROFILE%` for Known Folder Move `Documents` directories (preferring any containing `Lessons`, or falling back to an existing OneDrive `Documents` folder when standard `%USERPROFILE%\Documents` does not exist).
   - Defaults to `%USERPROFILE%\Documents`.
5. **macOS (`darwin`):** Defaults to `<HOME>/Documents`.

### Additional Cross-OS Safeguards
- **Line endings:** `.gitattributes` enforces `eol=lf` across `.mjs`, `.sh`, `.ps1`, `.md`, `.json`, `.toml`, `.yml`, and `.svg`. All file and `stdin` readers normalize `\r\n` to `\n`.
- **Portable Markdown links:** `rebuild_index.mjs` converts relative paths to POSIX forward slashes (`/`) even on Windows.
- **Symlink-free installation:** `scripts/install.mjs` copies files by default so Windows users never hit Developer Mode or Administrator symlink errors.
- **OS-aware VS Code prompt directory:** Resolves `%APPDATA%\Code\User` (Windows), `<HOME>/Library/Application Support/Code/User` (macOS), and `$XDG_CONFIG_HOME/Code/User` or `<HOME>/.config/Code/User` (Linux).

---

## 4. Harness-Aware `SessionStart` Hook Contract (`skills/guides/scripts/session_start_index.mjs`)

`session_start_index.mjs` accepts `--format auto|antigravity|claude|gemini|cursor|plain`, `--root <path>`, and `--max-chars <n>` (default `5000`).

| Format | Auto-Detection Signal (`stdin` JSON) | Output Contract (`stdout`) |
| :--- | :--- | :--- |
| `antigravity` | `conversationId`, `artifactDirectoryPath`, or `workspacePaths` | `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}` |
| `claude` / `gemini` | `session_id` or `hook_event_name` | `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"..."}}` |
| `cursor` | `cursor_version` or `workspace_roots` | `{"additional_context":"...","continue":true}` |
| `plain` | Explicit `--format plain` | Raw Markdown text |

- **Empty/Missing KB:** Outputs `{}` (or empty string for `plain`) — zero startup noise.
- **Overflow Compaction (`> 5,000` chars):** Automatically collapses the full index into a topic-level summary (`- <topic>/ (N guides) — tags: ...`) and points the agent to `INDEX.md` / `rebuild_index.mjs --search`.
- **Fail-Open Guarantee:** Any unexpected I/O or parse failure is caught and outputs `{}` with exit code `0`.

---

## 5. Cross-IDE Adapter Matrix (`scripts/install.mjs`)

All 20 targets compile directly from `rules/AGENTS.md` and copy the self-contained `skills/guides/` directory. Shared files use idempotent `<!-- lessons-plugin:start --> ... <!-- lessons-plugin:end -->` markers so existing user rules are preserved on install and cleanly restored on `--uninstall`. (`<HOME>` resolves to `$HOME` on Unix/macOS and `%USERPROFILE%` on Windows.)

| Agent Flag | Global Targets | Project Targets (`<PROJECT_DIR>`) | Rule Adapter Format |
| :--- | :--- | :--- | :--- |
| `antigravity` | `<HOME>/.gemini/config/plugins/lessons-plugin/` | `.agents/plugins/lessons-plugin/` | Native bundle (excludes Claude/Gemini `commands/`, `docs/`, `tests/`) |
| `claude` | `<HOME>/.claude/{skills/guides,commands/guides.md,CLAUDE.md}` | `.claude/{skills/guides,commands/guides.md}` + `CLAUDE.md` | Marked block |
| `gemini` | `<HOME>/.gemini/extensions/lessons-plugin/` | `.gemini/extensions/lessons-plugin/` | Native `gemini-extension.json` bundle |
| `cursor` | `<HOME>/.cursor/{skills/guides,rules/lessons-guides.mdc,hooks.json}` | `.cursor/{skills/guides,rules/lessons-guides.mdc,hooks.json}` | `.mdc` (`alwaysApply: true`) + safe `hooks.json` merge |
| `windsurf` | `<HOME>/.codeium/windsurf/{skills/guides,memories/global_rules.md,global_workflows/guides.md}` | `.windsurf/{skills/guides,rules/lessons-guides.md,workflows/guides.md}` | `trigger: always_on` (project) / marked block (global) |
| `copilot` | `<HOME>/.copilot/{skills/guides,instructions/lessons-guides.instructions.md}` + OS-aware VS Code `User/prompts/guides.prompt.md` | `.github/{skills/guides,instructions/lessons-guides.instructions.md,prompts/guides.prompt.md}` | `applyTo: "**"` |
| `kiro` | `<HOME>/.kiro/steering/lessons-guides.md` + `<HOME>/.agents/skills/guides` | `.kiro/steering/lessons-guides.md` + `.agents/skills/guides` | `inclusion: always` |
| `trae` | `<HOME>/.trae/{user_rules/lessons-guides.md,skills/guides}` | `.trae/{rules/lessons-guides.md,skills/guides}` | Plain Markdown |
| `zed` | `<HOME>/.config/zed/AGENTS.md` + `<HOME>/.agents/skills/guides` | `.rules` + `.agents/skills/guides` | Marked block |
| `junie` | *(project-scoped)* | `.junie/{AGENTS.md,guidelines.md}` | Marked block |
| `cline` | `<Documents>/Cline/Rules/lessons-guides.md` + `<HOME>/.agents/skills/guides` | `.clinerules/lessons-guides.md` + `.agents/skills/guides` | Plain Markdown |
| `roo` | `<HOME>/.roo/{rules/lessons-guides.md,skills/guides}` | `.roo/{rules/lessons-guides.md,skills/guides}` | Plain Markdown |
| `kilocode` | `<HOME>/.kilocode/{rules/lessons-guides.md,skills/guides}` | `.kilocode/{rules/lessons-guides.md,skills/guides}` | Plain Markdown |
| `continue` | `<HOME>/.continue/rules/lessons-guides.md` | `.continue/rules/lessons-guides.md` | YAML frontmatter (`alwaysApply: true`) |
| `amazonq` | *(project-scoped)* | `.amazonq/rules/lessons-guides.md` | Plain Markdown |
| `augment` | `<HOME>/.augment/rules/lessons-guides.md` | `.augment/rules/lessons-guides.md` | Plain Markdown |
| `codex` | `<HOME>/.codex/AGENTS.md` + `<HOME>/.agents/skills/guides` | `AGENTS.md` + `.agents/skills/guides` | Marked block |
| `opencode` | `<HOME>/.config/opencode/{AGENTS.md,skills/guides}` | `AGENTS.md` + `.opencode/skills/guides` | Marked block |
| `goose` | `<HOME>/.config/goose/skills/guides` + `<HOME>/.agents/skills/guides` | `.goosehints` + `.agents/skills/guides` | Marked block (project) |
| `aider` | *(project-scoped)* | `CONVENTIONS.md` | Marked block |

---

## 6. Variant Architecture (`Redacted` vs. `Personal`)

`LessonsPlugin` ships two selectable editions from one repository with zero script duplication:

- **Default repo root (`Redacted`):** Direct URL installs (`agy plugin install https://...`, `npx skills add ...`, `gemini extensions install ...`) always receive the safe zero-secrets `Redacted` variant.
- **Minimal overlays (`variants/redacted/`, `variants/personal/`):** Hold only variant-specific `AGENTS.md`, `SKILL.md`, and (for `Personal`) `resources/credentials-template.md`. `scripts/install.mjs` compiles the chosen variant into the single active `lessons-plugin` install (preventing conflicting rules or duplicate `/guides` commands) and cleanly removes `credentials-template.md` when switching back to `Redacted`.
- **Hard security invariants enforced across *both* variants:**
  1. `isCredentialFile()` in `rebuild_index.mjs` unconditionally excludes `CREDENTIALS.local.md`, `*.local.md`, `*.creds.md`, and `*credentials*.md` from `INDEX.md`, `--search`, and `SessionStart` hooks. `INDEX.md` stays 100% blind to credential files.
  2. `ensureLessonsGitignore()` maintains an idempotent `# lessons-plugin:start ... # lessons-plugin:end` block in `<Documents>/Lessons/.gitignore` ignoring `*.local.md`, `CREDENTIALS*.md`, `*credentials*.md`, `.env*`, `*.pem`, and `*.key`.
  3. `secureCredentialPermissions()` locks credential sidecars to `0600` on Unix/macOS/WSL (`--secure-creds`).
  4. `auditSecrets()` (`--audit-secrets --mode redacted|personal`) scans regular `<guide>.md` files for high-signal secret patterns while ignoring template placeholders, flags stray credential files in `Redacted` mode, and checks `.gitignore` + `0600` permissions in `Personal` mode.
  5. `scripts/install.mjs` provides a zero-dependency `node:readline/promises` interactive wizard in TTYs, falls back safely to `redacted` in non-TTY scripts when `--variant` is omitted, and requires explicit `y/N` confirmation (or `--yes` in non-TTY scripts) before installing `Personal`.

---

## 7. Knowledge Base & Guide Contract

- **Root directory:** `<Documents>/Lessons/` (ignored directories during indexing: `_templates/`, `node_modules/`, and any `.*` hidden folder).
- **Topic folders:** Lowercase `kebab-case` reusable domain/technology/project slugs (e.g., `ai-agent-plugins/`, `docker-networking/`, `linux-storage/`). Conversation titles and dates are strictly forbidden.
- **Required YAML frontmatter:** `title`, `topic`, `type` (`how-to | troubleshooting | architecture | reference | playbook`), `tags` (inline or multiline list), `updated` (`YYYY-MM-DD`), `summary` (1 concise sentence).
- **Deterministic `INDEX.md`:** Sorted alphabetically by topic slug; `README.md` first within each topic, then alphabetically by relative path. No wall-clock timestamp is written (only the latest guide `updated` date), ensuring `--check` is 100% deterministic across machines, operating systems, and CI.
