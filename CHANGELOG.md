# Changelog

All notable changes to `LessonsPlugin` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-27

### Added
- Native Google Antigravity plugin (`plugin.json`, root `hooks.json`, `rules/AGENTS.md`, `skills/guides/SKILL.md`, `assets/logo.svg`).
- Native Claude Code plugin & marketplace manifests (`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `hooks/hooks.json`, `commands/guides.md`).
- Native Gemini CLI extension manifest (`gemini-extension.json`, `commands/guides.toml`).
- Self-contained `skills/guides/` bundle compatible with `skills.sh` / `npx skills` (`agentskills.io` open standard).
- Dual AI- and human-readable evergreen guide template (`skills/guides/resources/guide-template.md`).
- Zero-dependency Node.js ESM runtime scripts:
  - `paths.mjs` — Cross-OS `Documents/Lessons` resolver (Linux `XDG_DOCUMENTS_DIR`, macOS, Windows + OneDrive, WSL, `LESSONS_DIR`).
  - `rebuild_index.mjs` — Deterministic `INDEX.md` generator with `--init`, `--check`, `--search`, and `--resolve-path`.
  - `session_start_index.mjs` — Fail-open, 5,000-char-capped, harness-aware `SessionStart` hook (`antigravity`, `claude`, `gemini`, `cursor`, `plain`).
- Unified cross-IDE installer (`scripts/install.mjs`, `install.sh`, `install.ps1`, `package.json` `npx` bin) covering 20 AI IDEs and coding agents with `--dry-run` and clean `--uninstall`.
- Zero-dependency `node:test` test suite and 3-OS GitHub Actions CI matrix (`ubuntu-latest`, `macos-latest`, `windows-latest`).
