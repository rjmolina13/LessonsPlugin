# Changelog

All notable changes to `LessonsPlugin` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **One-liner online installer scripts (`scripts/online-install.sh` & `scripts/online-install.ps1`):**
  - Shortened via `https://i.rubyj.xyz/LessonsInstaller.sh` (macOS/Linux/WSL `curl -fsSL ... | bash`) and `https://i.rubyj.xyz/LessonsInstaller.ps1` (Windows PowerShell `irm ... | iex`).
  - Downloads the GitHub repository archive (zero `git` requirement) into an isolated temporary directory, runs `scripts/install.mjs` from the user's real CWD (with `/dev/tty` interactive reconnect on Unix and shell-safe error handling on PowerShell), and guarantees full temp-directory cleanup on exit.
  - Added hermetic end-to-end online installer tests across all 3 CI operating systems and direct source transparency links in `README.md`.

## [1.1.0] - 2026-12-30

### Added
- **Two selectable plugin variants (`Redacted` & `Personal`):**
  - `Redacted` (`--variant redacted`, default for direct remote installs): strictly strips all user auth, API keys, tokens, cookies, and private endpoints from `<Documents>/Lessons/`.
  - `Personal` (`--variant personal`): keeps regular topic guides 100% secret-free while storing topic-related auth and credentials inside a separate per-topic `<topic-slug>/CREDENTIALS.local.md` sidecar (on-demand read only, never echoed raw in chat).
- **Variant overlays (`variants/redacted/`, `variants/personal/`)** including `variants/personal/resources/credentials-template.md`, compiled cleanly at install time with zero script duplication.
- **Zero-dependency cross-OS interactive installer wizard** in `scripts/install.mjs` (using `node:readline/promises` with TTY detection and non-interactive CLI flags `--variant`, `--interactive`/`-i`, `--yes`/`-y`, `--list-variants`, `--version`) plus explicit `y/N` security confirmation for `Personal` mode.
- **Hard security guardrails in `rebuild_index.mjs`:**
  - Always excludes `CREDENTIALS.local.md`, `*.local.md`, and `*credentials*.md` from `INDEX.md`, search results, and `SessionStart` hooks in both variants.
  - Auto-maintains `<Documents>/Lessons/.gitignore` with an idempotent ignore block for local credential files and secrets.
  - Enforces owner-only `0600` file permissions on POSIX/macOS/WSL (`--secure-creds`).
  - Zero-dependency secret-pattern scanner (`--audit-secrets --mode redacted|personal`) to catch leaked tokens/keys in regular guides and stray credential files in `Redacted` mode.
- Portable cross-OS project documentation under `docs/` (`SUMMARY.md`, `ARCHITECTURE.md`, `HANDOFF.md`).

## [1.0.0] - 2026-11-27

### Added
- Native Google Antigravity plugin (`plugin.json`, root `hooks.json`, `rules/AGENTS.md`, `skills/guides/SKILL.md`, `assets/logo.svg`).
- Native Claude Code plugin & marketplace manifests (`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `hooks/hooks.json`, `commands/guides.md`).
- Native Gemini CLI extension manifest (`gemini-extension.json`, `commands/guides.toml`).
- Self-contained `skills/guides/` bundle compatible with `skills.sh` / `npx skills` (`agentskills.io` open standard).
- Dual AI- and human-readable evergreen guide template (`skills/guides/resources/guide-template.md`).
- Zero-dependency Node.js ESM runtime scripts (`paths.mjs`, `rebuild_index.mjs`, `session_start_index.mjs`).
- Unified cross-IDE installer (`scripts/install.mjs`, `install.sh`, `install.ps1`, `package.json` `npx` bin) covering 20 AI IDEs and coding agents with `--dry-run` and clean `--uninstall`.
- Zero-dependency `node:test` test suite and 3-OS GitHub Actions CI matrix (`ubuntu-latest`, `macos-latest`, `windows-latest`).
