---
description: Save, search, audit, or re-index reusable dual AI- and human-readable Markdown guides in ~/Documents/Lessons/.
argument-hint: "[save | search <query> | audit | rebuild-index | <topic>]"
---

Load and follow the `guides` skill (`skills/guides/SKILL.md`) for the user's arguments: `$ARGUMENTS`.

If no arguments were provided, default to `save`: distill the reusable knowledge uncovered in this conversation into `~/Documents/Lessons/<topic-slug>/`, keep every guide both AI- and human-readable (clear natural prose + YAML frontmatter), redact all secrets, and rebuild `INDEX.md`.
