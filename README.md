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
    A cross-IDE, cross-OS plugin that turns completed projects, solved bugs, and discoveries into a structured, dual AI- and human-readable Markdown knowledge base in <code>~/Documents/Lessons/</code>.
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
- **Zero drift across 20 AI IDEs & CLIs:** Author rules and skills once (`rules/AGENTS.md` + self-contained `skills/guides/`). Native manifests and the unified `scripts/install.mjs` compiler deliver tailored configs for every major AI editor and CLI.

### How It Works

```mermaid
flowchart LR
    Start["New Session"] --> Hook["SessionStart Hook\n(session_start_index.mjs)"]
    Hook -->|"Compact INDEX.md\n(<= 5,000 chars, fail-open)"| Agent["AI Coding Agent"]
    Rule["Lean Always-On Rule\n(rules/AGENTS.md)"] --> Agent
    Agent -->|"Relevant topic found"| Read["Read Specific Guide(s)\n<Documents>/Lessons/<topic>/*.md"]
    Agent -->|"Milestone done OR\nUser runs /guides"| Skill["Load /guides Skill\n(skills/guides/SKILL.md)"]
    Skill -->|"Merge-first + Dual AI/Human\n+ Redact secrets"| Write["Write / Update Guide"]
    Write --> Indexer["rebuild_index.mjs"]
    Indexer --> Index["Update INDEX.md"]
```

### Cross-IDE Compatibility

| Category | AI IDE / Coding Agent | Native / Recommended Install |
| :--- | :--- | :--- |
| **Native Plugin** | **Google Antigravity** (App, IDE, `agy` CLI) | `agy plugin install https://github.com/rjmolina13/LessonsPlugin` |
| **Native Plugin** | **Claude Code** (Anthropic) | `/plugin marketplace add rjmolina13/LessonsPlugin` -> `/plugin install lessons-plugin@lessons-plugin` |
| **Native Extension** | **Gemini CLI** | `gemini extensions install https://github.com/rjmolina13/LessonsPlugin` |
| **Universal Registry** | **`skills.sh` / `npx skills`** (15+ agents) | `npx skills add rjmolina13/LessonsPlugin` |
| **AI IDEs** | **Cursor**, **Windsurf**, **Kiro**, **Trae**, **Zed**, **JetBrains Junie** | `node scripts/install.mjs --agent <name>` (or `--agent auto`) |
| **IDE Extensions** | **GitHub Copilot**, **Cline**, **Roo Code**, **Kilo Code**, **Continue**, **Amazon Q**, **Augment** | `node scripts/install.mjs --agent <name>` |
| **CLI Agents** | **OpenAI Codex**, **OpenCode**, **Goose**, **Aider** | `node scripts/install.mjs --agent <name>` |

### Cross-OS Compatibility

All scripts and hooks use **zero-dependency Node.js ESM (`.mjs`, Node 18+ stdlib only)**:

- **Same binary everywhere:** `node` works identically under `sh -c` (Linux/macOS/WSL) and `cmd /c` / PowerShell (Windows), avoiding Windows' `python3` Microsoft Store alias issues and Unix-only `jq`/`sed` dependencies.
- **Smart `Documents` resolution (`paths.mjs`):**
  - Explicit `--root <path>` or `LESSONS_DIR` environment variable always wins.
  - **Linux:** Reads `XDG_DOCUMENTS_DIR` from `~/.config/user-dirs.dirs` (supports localized distros), falling back to `~/Documents/Lessons`.
  - **Windows:** Detects standard `%USERPROFILE%\Documents` and OneDrive Known Folder Move paths (`%OneDrive%\Documents`, `OneDrive - *\Documents`).
  - **macOS:** Uses `~/Documents/Lessons`.
  - **WSL:** Defaults to `~/Documents/Lessons`; set `LESSONS_DIR=/mnt/c/Users/<user>/Documents/Lessons` to share one knowledge base between Windows IDEs and WSL CLIs.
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

* **Node.js >= 18** (no `npm install` or external packages required)
* Any supported AI IDE or coding agent CLI

### Installation

#### Option 1: Google Antigravity *(Recommended for Antigravity users)*

```bash
agy plugin install https://github.com/rjmolina13/LessonsPlugin
```

#### Option 2: Claude Code

```text
/plugin marketplace add rjmolina13/LessonsPlugin
/plugin install lessons-plugin@lessons-plugin
```

#### Option 3: Gemini CLI

```bash
gemini extensions install https://github.com/rjmolina13/LessonsPlugin
```

#### Option 4: Universal Agent Skills (`skills.sh` — works across 15+ agents)

```bash
npx skills add rjmolina13/LessonsPlugin
```

#### Option 5: Cross-IDE Installer (Cursor, Windsurf, Copilot, Kiro, Trae, Zed, Junie, Cline, Roo, Kilo, Continue, Amazon Q, Augment, Codex, OpenCode, Goose, Aider)

Clone once and install for detected agents (or specific targets):

* **macOS / Linux / WSL:**
  ```bash
  git clone https://github.com/rjmolina13/LessonsPlugin.git
  cd LessonsPlugin
  bash install.sh --agent auto
  ```
* **Windows (PowerShell):**
  ```powershell
  git clone https://github.com/rjmolina13/LessonsPlugin.git
  cd LessonsPlugin
  .\install.ps1 --agent auto
  ```
* **Direct `npx` (any OS):**
  ```bash
  npx github:rjmolina13/LessonsPlugin --agent cursor,copilot --scope project --project-dir .
  ```

To preview changes before writing, pass `--dry-run`. To cleanly remove installed files and marked rule blocks, pass `--uninstall`.

### Configuration

* **Custom Knowledge Base Path:** Set `LESSONS_DIR` in your shell profile (e.g., to point at an Obsidian vault, synced cloud folder, or shared Windows/WSL path):
  ```bash
  export LESSONS_DIR="$HOME/Documents/Lessons"
  ```
* **Bootstrap `<Documents>/Lessons/` Manually:**
  ```bash
  node skills/guides/scripts/rebuild_index.mjs --init
  ```
* **Antigravity Non-Workspace File Access:** Because `<Documents>/Lessons/` sits outside individual project workspaces, adding an allow permission grant for `~/Documents/Lessons/**` in Antigravity Settings avoids repeated cross-workspace read/write prompts.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE EXAMPLES -->
## Usage

### Slash Command Modes

| Command | Description |
| :--- | :--- |
| `/guides` or `/guides save [topic]` | Distill verified, reusable knowledge from the current session into `<Documents>/Lessons/<topic-slug>/` and rebuild `INDEX.md`. |
| `/guides search <query>` | Search `INDEX.md` and guides by topic, title, tag, or summary and read only relevant files. |
| `/guides audit` | Check for conversation-named folders, fragmented duplicate topics, missing frontmatter, or stale `INDEX.md`. |
| `/guides rebuild-index` | Deterministically regenerate `<Documents>/Lessons/INDEX.md`. |

### Knowledge Base Layout

```text
~/Documents/Lessons/
├── INDEX.md                              # Auto-maintained master TOC (never edited by hand)
├── _templates/
│   └── guide-template.md                 # Dual AI + human-readable Markdown template
├── docker-networking/                    # Reusable kebab-case topic folder (NOT a chat title)
│   ├── README.md
│   └── fixing-bridge-dns-timeouts.md
└── linux-storage/
    └── exfat-mount-permissions.md
```

Every guide starts with structured YAML frontmatter for fast indexing and predictable sections for both humans and AI agents:

```markdown
---
title: "Fixing Docker Bridge DNS Timeouts on Linux"
topic: "docker-networking"
type: "troubleshooting"
tags: ["docker", "dns", "systemd-resolved", "linux"]
updated: "2026-11-27"
summary: "Resolves intermittent container DNS timeouts caused by systemd-resolved stub listeners."
---
```

### CLI Utilities

```bash
# Print the resolved Lessons directory for your OS/environment
node skills/guides/scripts/rebuild_index.mjs --resolve-path

# Bootstrap <Documents>/Lessons/ non-destructively
node skills/guides/scripts/rebuild_index.mjs --init

# Rebuild INDEX.md
node skills/guides/scripts/rebuild_index.mjs

# Verify INDEX.md is up to date (exits 1 if stale)
node skills/guides/scripts/rebuild_index.mjs --check

# Search guides by keyword
node skills/guides/scripts/rebuild_index.mjs --search "docker dns"

# List all 20 supported AI IDE/agent installer targets
node scripts/install.mjs --list-agents
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

- [x] Self-contained Antigravity plugin (`plugin.json`, root `hooks.json`, `rules/AGENTS.md`, `/guides` skill, SVG logo)
- [x] Native Claude Code plugin & marketplace manifests + Gemini CLI extension manifest
- [x] Universal `skills.sh` / `agentskills.io` self-contained skill bundle
- [x] Unified zero-dependency Node.js ESM installer & `--uninstall` across 20 AI IDEs and CLIs
- [x] Cross-OS path resolution (Linux XDG, macOS, Windows + OneDrive, WSL) and 3-OS CI matrix
- [ ] Optional Obsidian wikilink / tag preset flag for `rebuild_index.mjs`
- [ ] Optional multi-root KB support (personal `~/Documents/Lessons/` + team repo `docs/solutions/`)
- [ ] Publish to official Antigravity Plugin Marketplace & `skills.sh` directory

See the [open issues](https://github.com/rjmolina13/LessonsPlugin/issues) for a full list of proposed features and known issues.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are what make the open-source community an awesome place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Run the test suite (`npm test` / `node --test tests/*.test.mjs`) and `agy plugin validate .` (if Antigravity CLI is installed)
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
