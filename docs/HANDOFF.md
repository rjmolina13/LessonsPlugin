# LessonsPlugin — Cross-Machine & Cross-OS Handoff Guide

Use this document when **transferring `LessonsPlugin` from the origin Linux machine to a different machine and/or operating system** (Windows, macOS, another Linux workstation, or WSL), resuming development, or onboarding a new AI coding session.

---

## 1. Handoff Overview (Origin -> Target Machine)

### What Is Being Handed Off
1. **The `LessonsPlugin` Repository (`<REPO_ROOT>`):**
   - Branch `main` (`v1.1.0`), including `Redacted` & `Personal` variants, interactive + CLI cross-OS installer, and `docs/`.
   - Zero external runtime dependencies (Node.js `>= 18` built-ins only; no `npm install`).
   - Canonical GitHub remote: `https://github.com/rjmolina13/LessonsPlugin.git`.
2. **Optional Personal Knowledge Base (`<Documents>/Lessons/`):**
   - Contains your curated evergreen guides (`<topic-slug>/*.md`), `_templates/guide-template.md`, and `INDEX.md`.
   - Transfer this folder separately (or via a private repo / cloud sync) if you want your existing guides on the new machine; otherwise `install.mjs` will bootstrap a fresh `<Documents>/Lessons/` automatically.

### Origin Machine Reference (Linux Example)
Typical source paths on a Linux authoring workstation before transferring:
- **Repository:** `~/projects/LessonsPlugin`
- **Installed Antigravity plugin:** `~/.gemini/config/plugins/lessons-plugin`
- **Knowledge base:** `~/Documents/Lessons` (containing `_templates/`, `INDEX.md`, `.gitignore`, and reusable `<topic-slug>/` folders)
- **Global configs (untouched by `LessonsPlugin`):** `~/.gemini/AGENTS.md`, `~/.gemini/config/rules/`, `~/.gemini/config/hooks.json`

---

## 2. Step-by-Step Transfer Procedure

### Step A — Export From the Origin Machine (Choose One)

**Option 1: Push to GitHub *(Recommended)***
```bash
# Run inside the origin repo directory
git status
git add -A
git commit -m "docs: add portable architecture, summary, and cross-OS handoff guides"
git remote add origin https://github.com/rjmolina13/LessonsPlugin.git
git push -u origin main
git tag -a v1.0.0 -m "LessonsPlugin v1.0.0"
git push origin v1.0.0
```

**Option 2: Offline Git Bundle (USB / LAN / Air-Gapped Transfer)**
```bash
# Run inside the origin repo directory (after committing any local changes)
git bundle create LessonsPlugin.bundle --all
```
*(Optional)* Archive `<Documents>/Lessons/` separately (e.g., `tar -czf Lessons-kb.tar.gz -C "$HOME/Documents" Lessons`) if you want to migrate existing guides to the target machine.

---

### Step B — Set Up on the New Machine (Windows, macOS, Linux, or WSL)

#### 1. Verify Prerequisite
Confirm **Node.js `>= 18`** is installed:
```bash
node -v
```

#### 2. Obtain the Repository (`<REPO_ROOT>`)
- **From GitHub:**
  ```bash
  git clone https://github.com/rjmolina13/LessonsPlugin.git
  cd LessonsPlugin
  ```
- **From Offline Bundle:**
  ```bash
  git clone LessonsPlugin.bundle LessonsPlugin
  cd LessonsPlugin
  ```

#### 3. Run the Zero-Dependency Test Suite on the Target OS
Run from inside `<REPO_ROOT>` (works identically in Bash, Zsh, CMD, and PowerShell):
```bash
node --test tests/lessons-plugin.test.mjs
```
Confirm all 6 test suites pass on the target OS before installing.

#### 4. Install for Your AI IDE(s) on the Target Machine

- **One-liner online installer *(No `git` clone required; auto-cleans temp files)*:**
  - *Windows (PowerShell):*
    ```powershell
    irm https://i.rubyj.xyz/LessonsInstaller.ps1 | iex
    ```
  - *macOS / Linux / WSL:*
    ```bash
    curl -fsSL https://i.rubyj.xyz/LessonsInstaller.sh | bash
    ```
- **Local interactive wizard (from cloned repo — lets you choose `Redacted` vs. `Personal`, IDEs, scope, and KB path):**
  - *macOS / Linux / WSL:*
    ```bash
    bash install.sh
    ```
  - *Windows (PowerShell):*
    ```powershell
    .\install.ps1
    ```
- **Or install non-interactively with explicit CLI flags (any OS):**
  ```bash
  # Example: Redacted variant (zero secrets) for Google Antigravity globally
  node scripts/install.mjs --variant redacted --agent antigravity --yes

  # Example: Personal variant (per-topic CREDENTIALS.local.md) for Antigravity + Cursor
  node scripts/install.mjs --variant personal --agent antigravity,cursor --yes

  # Preview without writing
  node scripts/install.mjs --variant personal --agent auto --dry-run --yes

  # List variants and all 20 supported agent targets
  node scripts/install.mjs --list-variants
  node scripts/install.mjs --list-agents
  ```
- **Native CLI alternatives (once pushed to GitHub):**
  - Antigravity: `agy plugin install https://github.com/rjmolina13/LessonsPlugin`
  - Claude Code: `/plugin marketplace add rjmolina13/LessonsPlugin` -> `/plugin install lessons-plugin@lessons-plugin`
  - Gemini CLI: `gemini extensions install https://github.com/rjmolina13/LessonsPlugin`
  - `skills.sh`: `npx skills add rjmolina13/LessonsPlugin`

#### 5. Migrate Existing Guides & Rebuild `INDEX.md`
1. Check where `LessonsPlugin` resolves `<Documents>/Lessons` on the new OS:
   ```bash
   node skills/guides/scripts/rebuild_index.mjs --resolve-path
   ```
   *(On Windows, this automatically respects OneDrive Known Folder Move when active; on Linux, it honors `XDG_DOCUMENTS_DIR`; on any OS, you can override it by setting the `LESSONS_DIR` environment variable.)*
2. If you transferred your existing `Lessons/` folder from the origin machine, copy its topic subdirectories (`ai-agent-plugins/`, etc.) into the resolved path, then regenerate `INDEX.md`:
   ```bash
   node skills/guides/scripts/rebuild_index.mjs
   node skills/guides/scripts/rebuild_index.mjs --check
   ```

#### 6. OS-Specific Post-Setup Notes
- **Windows + WSL Shared Knowledge Base:** Set `LESSONS_DIR` in your WSL shell profile (`~/.bashrc` or `~/.zshrc`) to your Windows path (e.g., `export LESSONS_DIR="/mnt/c/Users/<WinUser>/Documents/Lessons"` or your OneDrive Documents path) so Windows IDEs and WSL CLI agents share one unified `Lessons` folder.
- **Windows Line Endings:** `.gitattributes` enforces LF (`\n`) for scripts, Markdown, and JSON. If cloning with `core.autocrlf=true`, Git will still keep repo scripts clean, and all `.mjs` scripts normalize `\r\n` automatically.
- **Antigravity Non-Workspace File Access:** In Antigravity Settings on the new machine, add an allow grant for your resolved `<Documents>/Lessons/**` directory so cross-workspace guide reads and writes do not prompt repeatedly.
- **Antigravity Validation (if `agy` CLI is installed):**
  ```bash
  agy plugin validate .
  agy plugin validate "<HOME>/.gemini/config/plugins/lessons-plugin"
  ```

---

## 3. Ongoing Development & Local Sync Workflow (Any OS)

Always edit files inside **`<REPO_ROOT>`** (never directly inside the installed plugin copy), then verify and sync:

```bash
# Run from <REPO_ROOT>
node --test tests/lessons-plugin.test.mjs
node scripts/install.mjs --agent antigravity --skip-init-kb
```
If `agy` is installed, run `agy plugin validate .` after manifest, skill, rule, or hook changes.

---

## 4. Roadmap / Pending Post-Handoff Items

- [ ] Push `main` and tag `v1.0.0` to `https://github.com/rjmolina13/LessonsPlugin` and verify the 3-OS GitHub Actions CI matrix (`ubuntu-latest`, `macos-latest`, `windows-latest`) passes.
- [ ] Test remote installs (`agy plugin install`, `npx skills add`, `npx github:rjmolina13/LessonsPlugin`) from the published repository.
- [ ] *(v1.1+)* Optional Obsidian wikilink / alias preset in `rebuild_index.mjs`.
- [ ] *(v1.1+)* Multi-root KB support (personal `<Documents>/Lessons/` + workspace `docs/solutions/`).
- [ ] *(v1.1+)* Submit `rjmolina13/LessonsPlugin` to the Antigravity Plugin Marketplace and verify indexing on `skills.sh`.

---

## 5. Quick Orientation for the Next AI Session (On the New Machine)

When resuming work on `LessonsPlugin` in a fresh session on any OS:
1. Read [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) before modifying manifests, `paths.mjs`, `rebuild_index.mjs`, `session_start_index.mjs`, or `scripts/install.mjs`.
2. Preserve **zero external runtime dependencies** (Node.js `>= 18` stdlib only) and keep `skills/guides/` 100% self-contained for `npx skills add`.
3. Never hardcode OS-specific paths, user home directories, or `python3` in hooks/scripts; always route paths through `skills/guides/scripts/paths.mjs` and invoke scripts via `node`.
4. Preserve `EXCLUDE_FROM_ANTIGRAVITY` and `EXCLUDE_FROM_BUNDLE` in `scripts/install.mjs` so Claude/Gemini `commands/` and repo `docs/`/`tests/` are excluded from Antigravity installs, and never add unsupported top-level keys to `plugin.json`.
5. Run `node --test tests/lessons-plugin.test.mjs` (and `agy plugin validate .` if available) after every change.
