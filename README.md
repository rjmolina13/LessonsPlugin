<!-- Improved compatibility of back to top link: See: https://github.com/othneildrew/Best-README-Template/pull/73 -->
<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]
[![CI][ci-shield]][ci-url]
[![Cross-OS][os-shield]][ci-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/rjmolina13/LessonsPlugin">
    <img src="assets/logo.svg" alt="LessonsPlugin Logo" width="96" height="96">
  </a>

  <h3 align="center">LessonsPlugin</h3>

  <p align="center">
    A cross-IDE, cross-OS plugin that turns completed projects, solved bugs, and discoveries into a structured, dual AI- and human-readable Markdown knowledge base in <code>~/Documents/Lessons/</code> — available in <strong>Redacted</strong> (zero-secrets) and <strong>Personal</strong> (per-topic local credentials) variants.
    <br />
    <a href="#getting-started"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="#usage">View Usage</a>
    &middot;
    <a href="https://github.com/rjmolina13/LessonsPlugin/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/rjmolina13/LessonsPlugin/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#two-variants-redacted-vs-personal">Two Variants: Redacted vs. Personal</a></li>
        <li><a href="#how-it-works">How It Works</a></li>
        <li><a href="#cross-ide-compatibility">Cross-IDE Compatibility</a></li>
        <li><a href="#cross-os-compatibility">Cross-OS Compatibility</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#configuration">Configuration</a></li>
      </ul>
    </li>
    <li>
      <a href="#usage">Usage</a>
      <ul>
        <li><a href="#slash-command-modes">Slash Command Modes</a></li>
        <li><a href="#knowledge-base-layout">Knowledge Base Layout</a></li>
        <li><a href="#cli-utilities">CLI Utilities</a></li>
      </ul>
    </li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

AI coding sessions uncover hard-won debugging insights, architecture decisions, and environment setups—and then bury them inside disposable chat transcripts. **LessonsPlugin** fixes that with a lightweight, zero-dependency progressive-disclosure loop:

- **Before non-trivial work (Zero-friction recall):** A fail-open, size-capped `SessionStart` hook injects the compact `<Documents>/Lessons/INDEX.md` overview once per session. The agent sees every existing topic immediately and loads **only** the specific guide(s) relevant to the current task.
- **After meaningful milestones (Reusable capture):** When a project completes, a tricky root cause is resolved, or you type `/guides`, the agent distills the verified knowledge into a reusable, topic-organized Markdown guide under `<Documents>/Lessons/<topic-slug>/` (never named after chat titles) and deterministically rebuilds `INDEX.md`.
- **Both AI- and human-readable:** Every guide pairs structured YAML frontmatter, predictable headings, and exact error strings/commands for deterministic AI retrieval with clear, natural, complete Markdown prose that renders cleanly in VS Code, Obsidian, GitHub, and any Markdown viewer.
- **Zero drift across 20 AI IDEs & CLIs:** Author once and install either variant cleanly across Antigravity, Claude Code, Gemini CLI, `skills.sh`, Cursor, Windsurf, Copilot, Kiro, Trae, Zed, Junie, Cline, Roo Code, Kilo Code, Continue, Amazon Q, Augment, Codex, OpenCode, Goose, and Aider.

### Two Variants: `Redacted` vs. `Personal`

One repository, one active installed variant (`lessons-plugin`), switchable cleanly anytime via the interactive or CLI installer:

| Feature | **`Redacted`** (`--variant redacted`, *Default*) | **`Personal`** (`--variant personal`) |
| :--- | :--- | :--- |
| **Best for** | Shared/synced KBs, team machines, public publishing, strict zero-secrets hygiene | Single-user private workstations where you want topic auth/creds stored alongside each topic |
| **Regular topic guides (`<guide>.md`)** | 100% secret-free (`<PLACEHOLDER>` only) | 100% secret-free (safe to share; links to `./CREDENTIALS.local.md`) |
| **Per-topic credentials file** | Disabled — never created or read | `<topic-slug>/CREDENTIALS.local.md` (owner-only `0600` on Unix/macOS) |
| **`INDEX.md` & `SessionStart` hooks** | Always blind to credential files | Always blind to credential files (secrets **never** auto-load at startup) |
| **AI credential read policy** | Never reads credential files | On-demand read only when active task needs auth; never echoes raw secrets in chat |
| **`<Documents>/Lessons/.gitignore`** | Auto-ignores `*.local.md`, `CREDENTIALS*.md`, `.env*`, `*.pem`, `*.key` | Same automatic `.gitignore` protection |
| **`/guides audit` secret scanner** | Scans regular guides AND flags any stray `CREDENTIALS.local.md` | Scans regular guides (ignores `CREDENTIALS.local.md`) and checks `.gitignore` + `0600` perms |

> [!WARNING]
> **Personal Variant Security Notice:** Once an AI coding agent reads a secret into its context window, indirect prompt injection or session logs can expose that secret. Never commit or sync `CREDENTIALS.local.md` to public repositories or shared folders. The interactive installer requires explicit `y/N` confirmation (or `--yes` in scripts) before installing `Personal`.

### How It Works

```mermaid
flowchart LR
    Start["New Session"] --> Hook["SessionStart Hook\n(session_start_index.mjs)"]
    Hook -->|"Compact INDEX.md\n(<= 5,000 chars, never includes creds)"| Agent["AI Coding Agent"]
    Rule["Active Variant Rule\n(Redacted OR Personal)"] --> Agent
    Agent -->|"Relevant topic found"| Read["Read Specific Guide(s)\n<Documents>/Lessons/<topic>/*.md"]
    Agent -->|"Personal only:\nAuth explicitly needed"| Creds["Read On-Demand\nCREDENTIALS.local.md (0600)"]
    Agent -->|"Milestone done OR\nUser runs /guides"| Skill["Load /guides Skill\n(skills/guides/SKILL.md)"]
    Skill -->|"Merge-first + Dual AI/Human\n+ Secret Audit"| Write["Write / Update Guide\n(+ CREDENTIALS.local.md in Personal)"]
    Write --> Indexer["rebuild_index.mjs"]
    Indexer --> Index["Update INDEX.md"]
```

### Cross-IDE Compatibility

| Category | AI IDE / Coding Agent | Native / Recommended Install |
| :--- | :--- | :--- |
| **Interactive / CLI Installer** *(All 20 Agents & Both Variants)* | **All supported IDEs & CLIs** | `bash install.sh` (Linux/macOS/WSL) or `.\install.ps1` (Windows) |
| **Native Plugin** | **Google Antigravity** (App, IDE, `agy` CLI) | `agy plugin install https://github.com/rjmolina13/LessonsPlugin` *(Redacted default)* |
| **Native Plugin** | **Claude Code** (Anthropic) | `/plugin marketplace add rjmolina13/LessonsPlugin` -> `/plugin install lessons-plugin@lessons-plugin` |
| **Native Extension** | **Gemini CLI** | `gemini extensions install https://github.com/rjmolina13/LessonsPlugin` |
| **Universal Registry** | **`skills.sh` / `npx skills`** (15+ agents) | `npx skills add rjmolina13/LessonsPlugin` *(Redacted default)* |
| **AI IDEs** | **Cursor**, **Windsurf**, **Kiro**, **Trae**, **Zed**, **JetBrains Junie** | `node scripts/install.mjs --variant <redacted\|personal> --agent <name>` |
| **IDE Extensions** | **GitHub Copilot**, **Cline**, **Roo Code**, **Kilo Code**, **Continue**, **Amazon Q**, **Augment** | `node scripts/install.mjs --variant <redacted\|personal> --agent <name>` |
| **CLI Agents** | **OpenAI Codex**, **OpenCode**, **Goose**, **Aider** | `node scripts/install.mjs --variant <redacted\|personal> --agent <name>` |

### Cross-OS Compatibility

All scripts, hooks, and the interactive installer use **zero-dependency Node.js ESM (`.mjs`, Node 18+ stdlib only)**:

- **Same binary everywhere:** `node` works identically under `sh -c` (Linux/macOS/WSL) and `cmd /c` / PowerShell (Windows), avoiding Windows' `python3` Microsoft Store alias issues and Unix-only `jq`/`sed` dependencies.
- **Smart `Documents` resolution (`paths.mjs`):**
  - Explicit `--root <path>` or `LESSONS_DIR` environment variable always wins.
  - **Linux:** Reads `XDG_DOCUMENTS_DIR` from `~/.config/user-dirs.dirs`, falling back to `~/Documents/Lessons`.
  - **Windows:** Detects standard `%USERPROFILE%\Documents` and OneDrive Known Folder Move paths (`%OneDrive%\Documents`, `OneDrive - *\Documents`).
  - **macOS:** Uses `~/Documents/Lessons`.
  - **WSL:** Defaults to `~/Documents/Lessons`; set `LESSONS_DIR=/mnt/c/Users/<user>/Documents/Lessons` to share one KB between Windows IDEs and WSL CLIs.
- **Windows-safe installs:** Copies files cleanly without requiring Windows symlink privileges, normalizes `\r\n` -> `\n`, and runs automated CI across `ubuntu-latest`, `macos-latest`, and `windows-latest`.

### Built With

* [![Node.js][Node-shield]][Node-url]
* [![Agent Skills][Skills-shield]][Skills-url]
* [![Markdown][Markdown-shield]][Markdown-url]
* [![GitHub Actions][GHA-shield]][GHA-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* **Node.js >= 18** (zero `npm install` or external packages required)
* Any supported AI IDE or coding agent CLI

### Installation

#### Option 1: One-Liner Online Installer *(Fastest — No `git` Required)*

Copy and run the one-liner for your OS. It downloads `LessonsPlugin` from GitHub into an isolated temporary directory, launches the interactive installer (letting you choose **`Redacted`** vs. **`Personal`**, target AI IDEs, scope, and KB path), and **automatically deletes all temporary downloaded files** on exit (success, error, or `Ctrl+C`):

* **Windows (PowerShell 5.1 & PowerShell 7+):**
  ```powershell
  irm https://i.rubyj.xyz/LessonsInstaller.ps1 | iex
  ```
  *With non-interactive CLI flags:*
  ```powershell
  & ([scriptblock]::Create((irm https://i.rubyj.xyz/LessonsInstaller.ps1))) --variant redacted --agent auto --yes
  ```

* **macOS / Linux / WSL:**
  ```bash
  curl -fsSL https://i.rubyj.xyz/LessonsInstaller.sh | bash
  ```
  *With non-interactive CLI flags:*
  ```bash
  curl -fsSL https://i.rubyj.xyz/LessonsInstaller.sh | bash -s -- --variant redacted --agent auto --yes
  ```

> [!NOTE]
> **Script Transparency & Verification:** Always inspect scripts before running remote one-liners. The `i.rubyj.xyz` short links transparently `302` redirect straight to this repository's raw files on GitHub (verifiable with `curl -fsSI https://i.rubyj.xyz/LessonsInstaller.sh` or `curl -fsSI https://i.rubyj.xyz/LessonsInstaller.ps1`):
> - **PowerShell script source:** [scripts/online-install.ps1](https://github.com/rjmolina13/LessonsPlugin/blob/main/scripts/online-install.ps1) ([raw](https://raw.githubusercontent.com/rjmolina13/LessonsPlugin/refs/heads/main/scripts/online-install.ps1))
> - **Bash script source:** [scripts/online-install.sh](https://github.com/rjmolina13/LessonsPlugin/blob/main/scripts/online-install.sh) ([raw](https://raw.githubusercontent.com/rjmolina13/LessonsPlugin/refs/heads/main/scripts/online-install.sh))
> - **Underlying Node.js installer:** [scripts/install.mjs](https://github.com/rjmolina13/LessonsPlugin/blob/main/scripts/install.mjs)
> - Pin a specific tag or commit with `LESSONS_PLUGIN_REF=v1.1.0` before running (defaults to `main`).

#### Option 2: Clone & Run Local Interactive Installer

If you prefer cloning the repository locally first:

* **macOS / Linux / WSL:**
  ```bash
  git clone https://github.com/rjmolina13/LessonsPlugin.git
  cd LessonsPlugin
  bash install.sh
  ```
* **Windows (PowerShell):**
  ```powershell
  git clone https://github.com/rjmolina13/LessonsPlugin.git
  cd LessonsPlugin
  .\install.ps1
  ```
* **Direct `npx` (any OS):**
  ```bash
  npx github:rjmolina13/LessonsPlugin
  ```

#### Option 3: Non-Interactive CLI Flags (Scripts / CI / Quick Switching)

```bash
# Install Redacted variant (zero secrets) for auto-detected IDEs
node scripts/install.mjs --variant redacted --agent auto --yes

# Install Personal variant (with per-topic CREDENTIALS.local.md) for Antigravity + Cursor
node scripts/install.mjs --variant personal --agent antigravity,cursor --yes

# Preview changes without writing
node scripts/install.mjs --variant personal --agent auto --dry-run --yes

# Switch an existing installation from Personal back to Redacted
node scripts/install.mjs --variant redacted --agent antigravity --yes

# Cleanly uninstall
node scripts/install.mjs --uninstall --agent antigravity
```

#### Option 4: Direct Native Harness Installs *(Defaults to `Redacted`)*

* **Google Antigravity:** `agy plugin install https://github.com/rjmolina13/LessonsPlugin`
* **Claude Code:** `/plugin marketplace add rjmolina13/LessonsPlugin` -> `/plugin install lessons-plugin@lessons-plugin`
* **Gemini CLI:** `gemini extensions install https://github.com/rjmolina13/LessonsPlugin`
* **Universal `skills.sh`:** `npx skills add rjmolina13/LessonsPlugin`

### Configuration

* **Custom Knowledge Base Path:** Set `LESSONS_DIR` in your shell profile (e.g., to point at an Obsidian vault, synced folder, or shared Windows/WSL path):
  ```bash
  export LESSONS_DIR="$HOME/Documents/Lessons"
  ```
* **Antigravity Non-Workspace File Access:** Add an allow grant for `<Documents>/Lessons/**` in Antigravity Settings to avoid repeated cross-workspace read/write prompts.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE EXAMPLES -->
## Usage

### Slash Command Modes

| Command | Description |
| :--- | :--- |
| `/guides` or `/guides save [topic]` | Distill verified, reusable learnings into `<Documents>/Lessons/<topic-slug>/` (+ `CREDENTIALS.local.md` in `Personal` mode) and rebuild `INDEX.md`. |
| `/guides search <query>` | Search `INDEX.md` and regular guides by topic, title, tag, or summary and read only matching files. |
| `/guides audit` | Check for conversation-named folders, duplicate topics, missing frontmatter, stale `INDEX.md`, and leaked secrets (`--audit-secrets`). |
| `/guides rebuild-index` | Deterministically regenerate `<Documents>/Lessons/INDEX.md` (always excludes credential files). |

### Knowledge Base Layout

```text
~/Documents/Lessons/
├── .gitignore                            # Auto-managed: ignores *.local.md, CREDENTIALS*.md, .env*, *.key
├── INDEX.md                              # Auto-maintained master TOC (100% blind to CREDENTIALS.local.md)
├── _templates/
│   ├── guide-template.md                 # Dual AI + human-readable guide template
│   └── credentials-template.md           # Created in Personal variant
├── docker-networking/                    # Reusable kebab-case topic folder (NOT a chat title)
│   ├── README.md                         # Secret-free guide
│   ├── fixing-bridge-dns-timeouts.md     # Secret-free guide
│   └── CREDENTIALS.local.md              # Personal variant ONLY (gitignored, 0600, excluded from INDEX.md)
└── linux-storage/
    └── exfat-mount-permissions.md
```

### CLI Utilities

```bash
# List available variants and all 20 supported AI IDE targets
node scripts/install.mjs --list-variants
node scripts/install.mjs --list-agents

# Print resolved <Documents>/Lessons path for your OS/environment
node skills/guides/scripts/rebuild_index.mjs --resolve-path

# Bootstrap <Documents>/Lessons/ non-destructively (redacted or personal)
node skills/guides/scripts/rebuild_index.mjs --init --variant personal

# Rebuild INDEX.md / verify staleness / enforce .gitignore & 0600 perms
node skills/guides/scripts/rebuild_index.mjs
node skills/guides/scripts/rebuild_index.mjs --check
node skills/guides/scripts/rebuild_index.mjs --secure-creds

# Scan regular guides for accidentally leaked secrets (exits 1 if findings exist)
node skills/guides/scripts/rebuild_index.mjs --audit-secrets --mode redacted
node skills/guides/scripts/rebuild_index.mjs --audit-secrets --mode personal

# Search regular guides by keyword
node skills/guides/scripts/rebuild_index.mjs --search "docker dns"
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

- [x] Self-contained Antigravity plugin (`plugin.json`, root `hooks.json`, `rules/AGENTS.md`, `/guides` skill, SVG logo)
- [x] Native Claude Code plugin & marketplace manifests + Gemini CLI extension manifest
- [x] Universal `skills.sh` / `agentskills.io` self-contained skill bundle
- [x] **Two variants (`Redacted` & `Personal`)** with isolated per-topic `CREDENTIALS.local.md`, `INDEX.md`/`SessionStart` exclusion, auto-`.gitignore`, `0600` perms, and zero-dep `--audit-secrets` scanner
- [x] **Interactive + CLI cross-OS installer** (`scripts/install.mjs`, `install.sh`, `install.ps1`) covering 20 AI IDEs/CLIs with `--dry-run` and clean `--uninstall`
- [x] Cross-OS path resolution (Linux XDG, macOS, Windows + OneDrive, WSL) and 3-OS CI matrix
- [ ] Optional zero-dependency AES-256-GCM at-rest lock/unlock helper (`node:crypto`) for `CREDENTIALS.local.md`
- [ ] Optional Obsidian wikilink / tag preset flag for `rebuild_index.mjs`
- [ ] Optional multi-root KB support (personal `<Documents>/Lessons/` + team repo `docs/solutions/`)
- [ ] Publish to official Antigravity Plugin Marketplace & `skills.sh` directory

See the [open issues](https://github.com/rjmolina13/LessonsPlugin/issues) for a full list of proposed features and known issues.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are what make the open-source community an awesome place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Run the test suite (`npm test` / `node --test`) and `agy plugin validate .` (if Antigravity CLI is installed)
4. Commit your Changes (`git commit -m 'feat: add AmazingFeature'`)
5. Push to the Branch (`git push origin feature/AmazingFeature`)
6. Open a Pull Request

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

**rjmolina13** — [https://github.com/rjmolina13](https://github.com/rjmolina13)

Project Link: [https://github.com/rjmolina13/LessonsPlugin](https://github.com/rjmolina13/LessonsPlugin)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [Best-README-Template](https://github.com/othneildrew/Best-README-Template) by Othneil Drew
* [Agent Skills Open Standard](https://agentskills.io) & [`skills.sh`](https://skills.sh)
* [Diátaxis Documentation Framework](https://diataxis.fr) & Compound Engineering knowledge-base patterns
* [Google Antigravity](https://antigravity.google) Plugin & Customization System

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/rjmolina13/LessonsPlugin.svg?style=for-the-badge
[contributors-url]: https://github.com/rjmolina13/LessonsPlugin/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/rjmolina13/LessonsPlugin.svg?style=for-the-badge
[forks-url]: https://github.com/rjmolina13/LessonsPlugin/network/members
[stars-shield]: https://img.shields.io/github/stars/rjmolina13/LessonsPlugin.svg?style=for-the-badge
[stars-url]: https://github.com/rjmolina13/LessonsPlugin/stargazers
[issues-shield]: https://img.shields.io/github/issues/rjmolina13/LessonsPlugin.svg?style=for-the-badge
[issues-url]: https://github.com/rjmolina13/LessonsPlugin/issues
[license-shield]: https://img.shields.io/github/license/rjmolina13/LessonsPlugin.svg?style=for-the-badge
[license-url]: https://github.com/rjmolina13/LessonsPlugin/blob/main/LICENSE
[ci-shield]: https://img.shields.io/github/actions/workflow/status/rjmolina13/LessonsPlugin/ci.yml?style=for-the-badge&label=CI
[ci-url]: https://github.com/rjmolina13/LessonsPlugin/actions/workflows/ci.yml
[os-shield]: https://img.shields.io/badge/OS-Linux%20%7C%20macOS%20%7C%20Windows%20%7C%20WSL-0F766E?style=for-the-badge
[Node-shield]: https://img.shields.io/badge/Node.js-%3E%3D18%20(Zero--Dep)-339933?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
[Skills-shield]: https://img.shields.io/badge/Agent%20Skills-Open%20Standard-1E3A5F?style=for-the-badge
[Skills-url]: https://agentskills.io/
[Markdown-shield]: https://img.shields.io/badge/Markdown-YAML%20Frontmatter-000000?style=for-the-badge&logo=markdown&logoColor=white
[Markdown-url]: https://commonmark.org/
[GHA-shield]: https://img.shields.io/badge/GitHub%20Actions-3--OS%20Matrix-2088FF?style=for-the-badge&logo=githubactions&logoColor=white
[GHA-url]: https://github.com/features/actions
