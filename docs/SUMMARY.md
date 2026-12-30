# LessonsPlugin — Project & Conversation Summary

> Portable record of the research, architectural evolution, implementation, verification, and initial deployment of **`LessonsPlugin`** (`https://github.com/rjmolina13/LessonsPlugin`), written for handoff to any machine or operating system (Windows, macOS, Linux, or WSL).

---

## 1. Objective & Outcome

**Original goal:** Establish a global AI-agent workflow that checks a structured `<Documents>/Lessons/` directory before conversations and distills knowledge uncovered across projects, debugging sessions, and investigations into reusable, topic-organized Markdown guides afterward—never named after disposable conversation titles.

**Delivered system:**
1. **Canonical Cross-IDE & Cross-OS GitHub Repository (`<REPO_ROOT>`):** Standalone Git repository (`main` branch, initial release `v1.0.0` at commit `4814a3d`) with zero runtime dependencies (Node.js `>= 18` built-ins only).
2. **Self-Contained Global Antigravity Plugin (`<HOME>/.gemini/config/plugins/lessons-plugin/`):** Bundles `plugin.json`, root `hooks.json`, `rules/AGENTS.md`, the `/guides` skill, and `assets/logo.svg`, leaving existing global rules (`<HOME>/.gemini/AGENTS.md`, `<HOME>/.gemini/config/rules/`) and global hooks (`<HOME>/.gemini/config/hooks.json`) untouched.
3. **Evergreen Knowledge Base (`<Documents>/Lessons/`):** Bootstrapped with `_templates/guide-template.md` and a deterministic `INDEX.md`, verified live with `/guides` and the `SessionStart` hook.

---

## 2. Evolution of the Design (Decision Timeline)

| Phase | Key Discovery / Requirement | Resulting Design Decision |
| :--- | :--- | :--- |
| **1. Initial Discovery** | In Antigravity, legacy `.agents/workflows/*.md` are deprecated; **Skills are first-class `/` slash commands** with progressive disclosure. Auditing the origin machine also revealed an oversized 42 KB `GEMINI.md` exceeding Antigravity's 24 KB per-file cap, and an existing `agentmemory` setup owning `/lesson` and global `hooks.json`. | Chose a **Hybrid Global Plugin** (Lean Rule + `/guides` Skill + `SessionStart` Index Hook) rather than rule-only or skill-only, using `/guides` to avoid colliding with `/lesson` and `/learn`. |
| **2. Dual Readability** | Guides under `<Documents>/Lessons/` must serve both human readers and AI agents equally well. | Standardized every guide on structured YAML frontmatter + predictable headings + exact errors/commands (AI-readable) paired with clear, natural, complete Markdown prose + labeled code blocks + standard relative links (human-readable). |
| **3. Global Rules Audit** | Audited the refactored global rules (`AGENTS.md` trimmed to 2.1 KB with a terse chat mode and 6-tier precedence hierarchy; 3 `model_decision` rules under `config/rules/`). | Selected **Option B (100% self-contained plugin)** so user global rules and `agentmemory`'s `hooks.json` stay untouched. Added an explicit carve-out overriding terse/shorthand chat styles inside guide files and placed `<Documents>/Lessons/` subordinate to live workspace code/lockfiles and global rules. |
| **4. Packaging & Naming** | Named the release **`LessonsPlugin`**, set maintainer to `github.com/rjmolina13`, and structured `README.md` on `othneildrew/Best-README-Template`. | Used `"name": "lessons-plugin"` (required lowercase kebab-case plugin ID) and `"displayName": "LessonsPlugin"` (UI title), square SVG logo (`assets/logo.svg`), 3 `suggestedPrompts`, MIT `LICENSE`, `CHANGELOG.md`, and `Best-README-Template` `README.md`. |
| **5. Cross-IDE & Cross-OS Expansion** | Research proved `python3` breaks on Windows (`cmd /c` Microsoft Store alias stub), `npx skills` (`skills.sh`) copies only `skills/<name>/`, Windows OneDrive redirects `Documents`, Linux distros localize via `XDG_DOCUMENTS_DIR`, and Windows symlinks require elevated privileges. | Switched the entire runtime to **zero-dependency Node.js ESM (`.mjs`, Node 18+ stdlib only)**; moved scripts & template inside `skills/guides/`; built harness-aware `session_start_index.mjs` (Antigravity, Claude Code, Gemini CLI, Cursor, Plain); created `paths.mjs` for cross-OS `Documents` resolution; built `scripts/install.mjs` covering **20 AI IDEs & agents** with copy-by-default and clean `--uninstall`; added a 3-OS GitHub Actions CI matrix (`ubuntu-latest`, `macos-latest`, `windows-latest`). |
| **6. Two-Variant Release (`v1.1.0`)** | Needed both a strict zero-secrets edition (`Redacted`) and a private workstation edition (`Personal`) storing topic auth/creds in a separate per-topic `.md` file, selectable via an interactive + CLI cross-OS installer. | Added minimal `variants/redacted/` and `variants/personal/` overlays (zero script duplication, root stays `Redacted`), per-topic `CREDENTIALS.local.md` (100% excluded from `INDEX.md`/`SessionStart`, auto-`.gitignore`, `0600` perms, on-demand read + no-echo), `--audit-secrets` scanner, and a zero-dep `node:readline/promises` interactive wizard with explicit `Personal` security confirmation (`--yes` in scripts). |

---

## 3. Repository File Inventory (Relative to `<REPO_ROOT>`)

| Relative Path | Role |
| :--- | :--- |
| [`plugin.json`](../plugin.json) | Google Antigravity native manifest (strict top-level schema) |
| [`hooks.json`](../hooks.json) | Google Antigravity root `SessionStart` hook (`--format antigravity`) |
| [`gemini-extension.json`](../gemini-extension.json) | Gemini CLI native extension manifest (`contextFileName: "rules/AGENTS.md"`) |
| [`package.json`](../package.json) | Zero-dependency ESM manifest with `npx` binary (`lessons-plugin`) |
| [`.claude-plugin/plugin.json`](../.claude-plugin/plugin.json) & [`marketplace.json`](../.claude-plugin/marketplace.json) | Claude Code native plugin and marketplace manifests |
| [`hooks/hooks.json`](../hooks/hooks.json) | Claude Code / Gemini CLI `SessionStart` hook (`${CLAUDE_PLUGIN_ROOT}`, `--format claude`) |
| [`commands/guides.md`](../commands/guides.md) & [`commands/guides.toml`](../commands/guides.toml) | Native slash command wrappers for Claude Code and Gemini CLI |
| [`assets/logo.svg`](../assets/logo.svg) | 128×128 transparent-background high-contrast SVG icon (~10% outer margin) |
| [`rules/AGENTS.md`](../rules/AGENTS.md) | Single-source-of-truth always-on rule (~1.7 KB, vendor-neutral) |
| [`skills/guides/SKILL.md`](../skills/guides/SKILL.md) | Self-contained `/guides` skill (`save`, `search`, `audit`, `rebuild-index`) |
| [`skills/guides/resources/guide-template.md`](../skills/guides/resources/guide-template.md) | Dual AI- and human-readable evergreen guide template |
| [`skills/guides/scripts/paths.mjs`](../skills/guides/scripts/paths.mjs) | Cross-OS `Documents/Lessons` and VS Code User path resolver |
| [`skills/guides/scripts/rebuild_index.mjs`](../skills/guides/scripts/rebuild_index.mjs) | Deterministic `INDEX.md` builder, `--init`, `--check`, `--search`, `--resolve-path` |
| [`skills/guides/scripts/session_start_index.mjs`](../skills/guides/scripts/session_start_index.mjs) | Harness-aware, fail-open, 5,000-char-capped `SessionStart` context injector |
| [`scripts/install.mjs`](../scripts/install.mjs) | Unified 20-agent installer, rule-adapter compiler, `--dry-run`, `--uninstall` |
| [`install.sh`](../install.sh) & [`install.ps1`](../install.ps1) | Thin macOS/Linux/WSL and Windows PowerShell wrappers verifying Node `>= 18` |
| [`scripts/online-install.sh`](../scripts/online-install.sh) & [`scripts/online-install.ps1`](../scripts/online-install.ps1) | Transparent one-liner online bootstrappers (`https://i.rubyj.xyz/LessonsInstaller.{sh,ps1}`): download archive to temp dir, run `install.mjs`, auto-clean temp dir |
| [`tests/lessons-plugin.test.mjs`](../tests/lessons-plugin.test.mjs) | Zero-dependency `node:test` test suite |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | 3-OS GitHub Actions CI (`ubuntu-latest`, `macos-latest`, `windows-latest`) |
| [`README.md`](../README.md), [`LICENSE`](../LICENSE), [`CHANGELOG.md`](../CHANGELOG.md), [`.gitattributes`](../.gitattributes), [`.gitignore`](../.gitignore) | Release documentation (`Best-README-Template`), MIT license, LF normalization |
| [`docs/SUMMARY.md`](./SUMMARY.md), [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/HANDOFF.md`](./HANDOFF.md) | Project summary, technical architecture reference, and cross-OS handoff guide |

---

## 4. Bugs Caught & Fixed During Initial Verification

1. **YAML Frontmatter Quoted Scalar + Inline Comment Bug (`skills/guides/scripts/rebuild_index.mjs`):**
   - *Symptom:* Lines like `type: "troubleshooting" # comment ignored` failed `s.startsWith('"') && s.endsWith('"')` because the trailing comment broke `endsWith('"')`, leaving literal quotes around `"troubleshooting"`.
   - *Fix:* Replaced `cleanScalar()` with character-by-character quote parsing up to the closing unescaped quote so trailing `#` comments are stripped while `#` inside quotes (e.g., `"Fixing Bridge DNS #1"`) is preserved. Covered by unit test.
2. **Duplicate Command-to-Skill Conversion in Antigravity (`scripts/install.mjs`):**
   - *Symptom:* `agy plugin validate` on the full multi-IDE repo reported `commands: 2 processed (converted to skills)` from `commands/guides.md` and `commands/guides.toml`, which would duplicate `skills/guides/SKILL.md` if copied into an Antigravity plugin install directory.
   - *Fix:* Added `EXCLUDE_FROM_ANTIGRAVITY` (and `"docs"` in `EXCLUDE_FROM_BUNDLE`) in `scripts/install.mjs` so installed Antigravity bundles register exactly `1` clean `guides` skill and `1` hook.

---

## 5. Verification Record (Origin Linux Machine)

All checks below passed on the origin Linux machine prior to handoff (re-run on the destination machine using the commands in [`docs/HANDOFF.md`](./HANDOFF.md)):

| Verification Gate | Result |
| :--- | :--- |
| `node --test tests/lessons-plugin.test.mjs` | **PASS** — 6/6 test suites passing (manifests, cross-OS paths, frontmatter, indexer, harness hooks + cap + fail-open, all 20 IDE adapters install & uninstall) |
| `agy plugin validate .` (source repo) | **PASS** — `[ok]` |
| `agy plugin validate <PLUGIN_INSTALL_DIR>` (installed bundle) | **PASS** — `[ok]` (`skills: 1`, `hooks: 1`, `commands: skipped`) |
| Antigravity `GetAllPlugins` RPC inventory | **PASS** — `dir: "lessons-plugin"`, `isGlobal: true`, `disabled: false`, `skills: ["guides"]`, `rules: [".../rules/AGENTS.md"]`, `hooks: true` |
| Global config isolation check | **PASS** — Existing `AGENTS.md`, `config/rules/`, and `config/hooks.json` untouched |
| Live `/guides` & `SessionStart` end-to-end test | **PASS** — Created `ai-agent-plugins/cross-ide-cross-os-plugin-packaging.md`, rebuilt `INDEX.md` (`--check` exit `0`), and verified `SessionStart` hook returned valid `injectSteps` JSON (`2,649` chars) |

---

## 6. Origin Machine Path Reference (Generic Linux Example)

When migrating from a Linux workstation to another OS (Windows, macOS, or WSL), typical source locations are:

- Source repository path: `~/projects/LessonsPlugin`
- Antigravity plugin install: `~/.gemini/config/plugins/lessons-plugin`
- Evergreen knowledge base: `~/Documents/Lessons` (topic subdirectories such as `ai-agent-plugins/`, `docker-networking/`, `linux-storage/`)
