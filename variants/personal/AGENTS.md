# LessonsPlugin (Personal) — Evergreen Knowledge Base & Topic Credentials (`~/Documents/Lessons/`)

## 1. Before Non-Trivial Work (Progressive Recall)
- Inspect the injected `Lessons/INDEX.md` overview (or read `<Documents>/Lessons/INDEX.md` directly if no startup hook injected it; respect `LESSONS_DIR` when set).
- Load **only** the specific `.md` guide(s) relevant to the current task—never dump the entire folder into context.
- **On-Demand Topic Credentials:** Only check and read `<Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md` when the active task explicitly requires authenticating, logging in, or connecting to that topic's service (or when the user asks). Never echo raw secret values back in chat replies unless explicitly requested, and never copy secrets into regular guides or Git-tracked workspace files.
- **Strict Precedence:** Treat saved guides as reusable reference knowledge subordinate to (1) current user instructions, (2) active workspace code, lockfiles, and configs, and (3) active global/project rules. If live workspace truth contradicts an older guide, follow live truth and update the stale guide.

## 2. After Meaningful Milestones (Hybrid Capture)
- When a project finishes, a tricky bug or root cause is resolved, a reusable setup/architecture is established, or significant reusable knowledge is uncovered—or whenever the user invokes `/guides`—load the `guides` skill (`skills/guides/SKILL.md`) to create or update reusable topic guide(s) under `<Documents>/Lessons/<topic-slug>/` and rebuild `INDEX.md`.
- Skip trivial one-off Q&A, syntax lookups, unfinished dead-ends, and scratch experiments.

## 3. Quality, Dual Readability & Credential Separation Gates
- **Reusable Topic Folders Only:** Never name subdirectories or files after conversation titles or dates. Organize by reusable `kebab-case` domain, technology, or project slugs (e.g., `docker-networking`, `linux-storage`, `nextjs-app-router`) and merge into existing topics first.
- **Both AI- and Human-Readable:** Every guide must combine structured YAML frontmatter, predictable headings, and exact errors/commands/versions for deterministic AI parsing with clear, natural, complete Markdown prose for human reading. **Override terse or shorthand chat styles inside guide files** while keeping chat replies concise.
- **Strict Guide / Credentials Separation (`Personal` Variant):**
  - Keep every regular topic guide (`<guide>.md`) **100% secret-free** so guides stay safe to share; link to `[CREDENTIALS.local.md](./CREDENTIALS.local.md)` when relevant.
  - Store topic-related auth, credentials, API keys, tokens, accounts, cookies/profile notes, and private endpoints **only** inside `<Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md` (excluded from `INDEX.md`, excluded from `SessionStart` hooks, gitignored by `<Documents>/Lessons/.gitignore`, and `0600` owner-only on Unix/macOS).
- **Complementary to Episodic Memory:** Keep short-lived session traces and one-line behavioral tweaks in episodic memory systems (such as `agentmemory` or IDE auto-memory); write curated, durable reusable guides to `<Documents>/Lessons/`.
