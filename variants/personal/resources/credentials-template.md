---
topic: "<kebab-case-topic-slug>"
updated: "YYYY-MM-DD"
sensitivity: "local-only"
---

# <Topic Name> — Local Credentials & Auth Reference

> **LOCAL-ONLY SENSITIVE FILE (`LessonsPlugin Personal` Variant)**
> - Never commit this file to Git, sync to public storage, or paste its values into regular topic guides.
> - Automatically excluded from `INDEX.md`, `SessionStart` hooks, and `<Documents>/Lessons/.gitignore`.
> - AI agents read this file **only on demand** when authenticating for this topic and must not echo raw secrets in chat unless explicitly asked.

## Accounts & Endpoints

| Service / Resource | Account / Username | Endpoint / Host | Auth Method | Notes / Expiry |
| :--- | :--- | :--- | :--- | :--- |
| `<service-name>` | `<email-or-user>` | `<url-or-host>` | `<oauth / api-key / ssh / cookie>` | `<rotation or scope notes>` |

## Tokens, Keys & Secrets

- **`<ENV_VAR_OR_KEY_NAME>`:** `<value>` *(scope: `<read/write>`, expires: `<date or never>`)*

## Local Profiles, Keyrings & Auth Paths

- **Config / Session File:** `<path-to-profile-or-cookie-store>`
- **Re-auth / Refresh Command:**
  ```bash
  # Command to renew session or verify authentication
  ```

## Related Topic Guides
- [Topic Guide](./README.md)
