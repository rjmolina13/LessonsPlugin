---
name: guides
description: >-
  Distill completed projects, solved bugs, architectures, and workflows into
  reusable, dual AI- and human-readable evergreen Markdown guides under
  ~/Documents/Lessons/<topic-slug>/ while storing topic-related auth and
  credentials in a separate local-only CREDENTIALS.local.md sidecar per topic.
  Search existing guides, audit folder hygiene and leaks, and rebuild INDEX.md.
  Use automatically after meaningful milestones or whenever the user invokes /guides.
argument-hint: "[save | search <query> | audit | rebuild-index | <topic>]"
user-invocable: true
---

# Guides (`Personal` Variant) — Evergreen Lessons & Per-Topic Credentials (`~/Documents/Lessons/`)

Manage a durable, cross-tool Markdown library of reusable engineering and domain guides stored in `<Documents>/Lessons/` (resolved portably via `LESSONS_DIR`, Linux `XDG_DOCUMENTS_DIR`, Windows OneDrive/Documents, or `~/Documents/Lessons`), paired with an isolated per-topic `CREDENTIALS.local.md` sidecar for local auth, accounts, tokens, and private endpoints.

Resolve helper script paths relative to this skill directory (`scripts/rebuild_index.mjs`, `resources/guide-template.md`, and `resources/credentials-template.md`).

---

## Supported Modes (`/guides [mode]`)

| Invocation | Action |
| :--- | :--- |
| `/guides` or `/guides save [topic]` | *(Default)* Distill verified, reusable learnings from the current session into `<Documents>/Lessons/<topic-slug>/`, save any topic-related auth/creds into `<topic-slug>/CREDENTIALS.local.md`, and rebuild `INDEX.md`. |
| `/guides search <query>` | Search `INDEX.md` and guides using `node scripts/rebuild_index.mjs --search "<query>"`, then read only matching `.md` files. |
| `/guides audit` | Inspect `<Documents>/Lessons/` for conversation-titled folders, duplicate/fragmented topics, missing YAML frontmatter, stale `INDEX.md` (`--check`), accidental secrets in regular guides (`--audit-secrets --mode personal`), `.gitignore` coverage, and `0600` permissions on `CREDENTIALS.local.md`. |
| `/guides rebuild-index` | Run `node scripts/rebuild_index.mjs` to deterministically regenerate `INDEX.md` (always excludes `CREDENTIALS.local.md`). |

---

## Authoring Procedure (`save` mode)

### 1. Resolve Root & Bootstrap If Needed
Run `node scripts/rebuild_index.mjs --resolve-path` (or `--init --variant personal` if `<Documents>/Lessons/` does not yet exist) so the root directory, `_templates/guide-template.md`, `_templates/credentials-template.md`, `.gitignore`, and `INDEX.md` are ready on any OS.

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
- **Regular Guides:** Descriptive, evergreen slugs inside the topic directory — e.g., `README.md` or `fixing-exfat-mount-permissions.md`.
- **Per-Topic Credentials Sidecar:** Always named **`CREDENTIALS.local.md`** inside the topic folder (`<Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md`).
- **Forbidden:** Never name folders or files after conversation titles, dates, or transient prompts.

### 4. Write Dual AI- & Human-Readable Evergreen Prose (Regular Guides Stay Secret-Free)
Start from `resources/guide-template.md` (or `<Documents>/Lessons/_templates/guide-template.md`). Every regular guide **must** satisfy both audiences simultaneously:

- **For Humans (explicitly override terse/shorthand chat styles inside guide files):**
  - Write clear, natural, complete sentences with logical headings and scannable bullets.
  - Use language-tagged fenced code blocks (`bash`, `json`, `ts`, `python`, etc.) and copy-pasteable commands.
  - Include concise tables or Mermaid diagrams when they clarify architecture or tradeoffs.
  - Use standard relative Markdown links (`[Other Guide](../other-topic/guide.md)`) so files render cleanly in VS Code, Obsidian, GitHub, and any Markdown viewer.
  - Strip chat narration ("In this session we tried X, then you said Y..."). Present only the distilled, reusable truth.
- **For AI Agents (deterministic progressive disclosure & zero guesswork):**
  - Include complete, valid YAML frontmatter (`title`, `topic`, `type`, `tags`, `updated`, `summary`).
  - Keep predictable core headings (`## When to Use`, `## Prerequisites / Environment`, `## Solution / Procedure`, `## Gotchas & Root Causes (Why)`, `## Verification / Quick Reference`, `## Related Guides`).
  - Record exact error strings, versions, flags, file paths, and verification commands rather than vague summaries.
- **Zero Secrets in Regular Guides:** Never put raw tokens, passwords, cookies, API keys, or private credentials inside regular `<guide>.md` files. Use placeholders (`<API_KEY>`, `<DB_HOST>`) and add a relative pointer (`See [CREDENTIALS.local.md](./CREDENTIALS.local.md)`) when credentials exist for the topic.

### 5. Save Topic Auth & Credentials to `CREDENTIALS.local.md` (When Applicable)
If the session established or relied on topic-specific auth, accounts, tokens, API keys, cookies, SSH/DB endpoints, or keyring/browser profile details:
1. Create or merge into `<Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md` using `resources/credentials-template.md` (or `<Documents>/Lessons/_templates/credentials-template.md`).
2. Keep the file clean, structured, and dual AI+human-readable (service/account table, auth flow/profile paths, rotation/expiry notes).
3. **Lock down permissions & `.gitignore`:** Run `node scripts/rebuild_index.mjs --secure-creds` (enforces `0600` owner-only permissions on Unix/macOS/WSL and ensures `<Documents>/Lessons/.gitignore` ignores `*.local.md` and `CREDENTIALS*.md`).
4. **Never echo raw secret values back in chat replies** unless the user explicitly asks to see them.

### 6. On-Demand Read Policy for `CREDENTIALS.local.md`
- `INDEX.md` and `SessionStart` hooks are intentionally **100% blind** to `CREDENTIALS.local.md` so secrets never auto-load at conversation start.
- Check and read `<Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md` **only** when the active task requires authenticating or connecting to that topic's service (or when the user asks).
- Never copy values from `CREDENTIALS.local.md` into regular guides or Git-tracked project files.

### 7. Rebuild `INDEX.md` & Verify Regular Guides Are Secret-Free
Run:
```bash
node scripts/rebuild_index.mjs --secure-creds && node scripts/rebuild_index.mjs --audit-secrets --mode personal
```
Confirm exit code `0`.

### 8. Report Concisely
Reply with clickable `file://` links to the created or updated guide(s), `CREDENTIALS.local.md` (if touched—without echoing raw secret values), and `INDEX.md`, plus a 1-sentence summary.

---

## Audit Procedure (`audit` mode)

1. Run `node scripts/rebuild_index.mjs --check` to verify whether `INDEX.md` is in sync.
2. Run `node scripts/rebuild_index.mjs --audit-secrets --mode personal` to verify regular guides contain zero leaked secrets (automatically ignoring `CREDENTIALS.local.md`) and verify `.gitignore` + `0600` permissions.
3. List all topic folders and `.md` files under `<Documents>/Lessons/` (excluding `_templates/` and hidden folders).
4. Flag any conversation-titled folders, near-duplicate topics, missing frontmatter, or unredacted secrets in regular guides (wait for user confirmation before deleting or renaming user files).

---

## Signal-over-Noise Gate
- **Save:** Completed project architectures, solved non-obvious bugs with root causes, verified setups/migrations, reusable runbooks, benchmarks, hard-won domain insights, and durable topic auth/connection details (in `CREDENTIALS.local.md`).
- **Skip:** Trivial syntax lookups, unfinished dead-ends, unverified guesses, or one-time throwaway OTP codes.
