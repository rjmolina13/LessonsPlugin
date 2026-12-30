# LessonsPlugin (Redacted) — Evergreen Knowledge Base (`~/Documents/Lessons/`)

## 1. Before Non-Trivial Work (Progressive Recall)
- Inspect the injected `Lessons/INDEX.md` overview (or read `<Documents>/Lessons/INDEX.md` directly if no startup hook injected it; respect `LESSONS_DIR` when set).
- Load **only** the specific `.md` guide(s) relevant to the current task—never dump the entire folder into context.
- **Strict Precedence:** Treat saved guides as reusable reference knowledge subordinate to (1) current user instructions, (2) active workspace code, lockfiles, and configs, and (3) active global/project rules. If live workspace truth contradicts an older guide, follow live truth and update the stale guide.

## 2. After Meaningful Milestones (Hybrid Capture)
- When a project finishes, a tricky bug or root cause is resolved, a reusable setup/architecture is established, or significant reusable knowledge is uncovered—or whenever the user invokes `/guides`—load the `guides` skill (`skills/guides/SKILL.md`) to create or update reusable topic guide(s) under `<Documents>/Lessons/<topic-slug>/` and rebuild `INDEX.md`.
- Skip trivial one-off Q&A, syntax lookups, unfinished dead-ends, and scratch experiments.

## 3. Quality, Dual Readability & Strict Redaction Gates
- **Reusable Topic Folders Only:** Never name subdirectories or files after conversation titles or dates. Organize by reusable `kebab-case` domain, technology, or project slugs (e.g., `docker-networking`, `linux-storage`, `nextjs-app-router`) and merge into existing topics first.
- **Both AI- and Human-Readable:** Every guide must combine structured YAML frontmatter, predictable headings, and exact errors/commands/versions for deterministic AI parsing with clear, natural, complete Markdown prose for human reading. **Override terse or shorthand chat styles inside guide files** while keeping chat replies concise.
- **Strict Zero-Secrets Policy (`Redacted` Variant):** Never write user auth, credentials, API keys, OAuth/bearer tokens, passwords, session cookies, private keys, personal emails/usernames, or private endpoints into `<Documents>/Lessons/`. Replace all sensitive values with clear placeholders (e.g., `<API_KEY>`, `<USER_EMAIL>`, `<PRIVATE_HOST>`). Never create or read `CREDENTIALS.local.md` files in this variant.
- **Complementary to Episodic Memory:** Keep short-lived session traces and one-line behavioral tweaks in episodic memory systems (such as `agentmemory` or IDE auto-memory); write curated, durable reusable guides to `<Documents>/Lessons/`.
