---
name: guides
description: >-
  Distill completed projects, solved bugs, architectures, and workflows into
  reusable, dual AI- and human-readable evergreen Markdown guides under
  ~/Documents/Lessons/<topic-slug>/, search existing guides, audit folder
  hygiene, and rebuild INDEX.md. Use automatically after meaningful milestones
  or whenever the user invokes /guides.
argument-hint: "[save | search <query> | audit | rebuild-index | <topic>]"
user-invocable: true
---

# Guides — Evergreen Lessons Knowledge Base (`~/Documents/Lessons/`)

Manage a durable, cross-tool Markdown library of reusable engineering and domain guides stored in `<Documents>/Lessons/` (resolved portably via `LESSONS_DIR`, Linux `XDG_DOCUMENTS_DIR`, Windows OneDrive/Documents, or `~/Documents/Lessons`).

Resolve helper script paths relative to this skill directory (`scripts/rebuild_index.mjs` and `resources/guide-template.md`).

---

## Supported Modes (`/guides [mode]`)

| Invocation | Action |
| :--- | :--- |
| `/guides` or `/guides save [topic]` | *(Default)* Distill verified, reusable learnings from the current session into `<Documents>/Lessons/<topic-slug>/` and rebuild `INDEX.md`. |
| `/guides search <query>` | Search `INDEX.md` and guides using `node scripts/rebuild_index.mjs --search "<query>"`, then read only matching `.md` files. |
| `/guides audit` | Inspect `<Documents>/Lessons/` for conversation-titled folders, duplicate/fragmented topics, missing YAML frontmatter, leaked secrets, or stale `INDEX.md` (`--check`). |
| `/guides rebuild-index` | Run `node scripts/rebuild_index.mjs` to deterministically regenerate `INDEX.md`. |

---

## Authoring Procedure (`save` mode)

### 1. Resolve Root & Bootstrap If Needed
Run `node scripts/rebuild_index.mjs --resolve-path` (or `--init` if `<Documents>/Lessons/` does not yet exist) so the root directory, `_templates/guide-template.md`, and `INDEX.md` are ready on any OS.

### 2. Inspect Existing Topics First (Merge-First Rule)
1. Read `<Documents>/Lessons/INDEX.md` and list existing subdirectories.
2. **Prefer updating or enriching an existing topic folder and guide** instead of creating overlapping folders.
3. Only create a new subdirectory when no existing topic cleanly covers the domain.

### 3. Enforce Reusable Topic & File Naming
- **Subdirectories:** Lowercase `kebab-case` domain, technology, architecture, or project slugs — e.g.:
  - `docker-networking/`
  - `linux-storage/`
  - `nextjs-app-router/`
  - `antigravity-setup/`
- **Files:** Descriptive, evergreen slugs inside the topic directory — e.g., `README.md` (topic overview) or `fixing-exfat-mount-permissions.md`.
- **Forbidden:** Never name folders or files after conversation titles, dates, or transient prompts (e.g., `chat-about-docker`, `tuesday-bug-fix`, `help-me-with-error`).

### 4. Write Dual AI- & Human-Readable Evergreen Prose
Start from `resources/guide-template.md` (or `<Documents>/Lessons/_templates/guide-template.md`). Every guide **must** satisfy both audiences simultaneously:

- **For Humans (explicitly override terse/shorthand chat styles inside guide files):**
  - Write clear, natural, complete sentences with logical headings and scannable bullets.
  - Use language-tagged fenced code blocks (`bash`, `json`, `ts`, `python`, etc.) and copy-pasteable commands.
  - Include concise tables or Mermaid diagrams when they clarify architecture or tradeoffs.
  - Use standard relative Markdown links (`[Other Guide](../other-topic/guide.md)`) so files render cleanly in VS Code, Obsidian, GitHub, and any Markdown viewer.
  - Strip chat narration ("In this session we tried X, then you said Y..."). Present only the distilled, reusable truth.
- **For AI Agents (deterministic progressive disclosure & zero guesswork):**
  - Include complete, valid YAML frontmatter at the top of every guide:
    ```yaml
    ---
    title: "<Clear, Reusable Guide Title>"
    topic: "<kebab-case-topic-slug>"
    type: "how-to" # how-to | troubleshooting | architecture | reference | playbook
    tags: ["tag-1", "tag-2"]
    updated: "YYYY-MM-DD"
    summary: "<One crisp sentence stating what this guide solves or teaches>"
    ---
    ```
  - Keep predictable core headings (`## When to Use`, `## Prerequisites / Environment`, `## Solution / Procedure`, `## Gotchas & Root Causes (Why)`, `## Verification / Quick Reference`, `## Related Guides`).
  - Record exact error strings, versions, flags, file paths, and verification commands rather than vague summaries.

### 5. Mandatory Secret-Redaction Gate
Before writing to disk, verify the drafted guide contains **zero** API keys, bearer/OAuth tokens, passwords, session cookies, private keys, certificates, or sensitive private credentials. Replace sensitive values with clear placeholders (`<API_KEY>`, `<DB_HOST>`).

### 6. Rebuild `INDEX.md` Deterministically
Run:
```bash
node scripts/rebuild_index.mjs
```
Confirm exit code `0`.

### 7. Report Concisely
Reply with clickable `file://` links to the created or updated guide(s) and `INDEX.md`, plus a 1-sentence summary of what was added or updated so the user can review or refine it.

---

## Audit Procedure (`audit` mode)

1. Run `node scripts/rebuild_index.mjs --check` to verify whether `INDEX.md` is in sync.
2. List all topic folders and `.md` files under `<Documents>/Lessons/` (excluding `_templates/` and hidden folders).
3. Flag any of the following and propose targeted cleanups (wait for user confirmation before deleting or renaming existing user guides):
   - Conversation-titled or date-stamped directories/files.
   - Near-duplicate topic folders that should be merged.
   - Guides missing required YAML frontmatter (`title`, `topic`, `type`, `tags`, `updated`, `summary`).
   - Guides containing raw chat transcripts, terse unreadable notes, or suspected secrets.

---

## Signal-over-Noise Gate
- **Save:** Completed project architectures, solved non-obvious bugs with root causes, verified setups/migrations, reusable runbooks, benchmarks, and hard-won domain insights.
- **Skip:** Trivial syntax lookups, unfinished dead-ends, unverified guesses, or information already trivial to read from a single config file.
