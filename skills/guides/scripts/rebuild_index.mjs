#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveLessonsDir } from "./paths.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_TEMPLATE_PATH = path.resolve(__dirname, "..", "resources", "guide-template.md");
const DEFAULT_CREDS_TEMPLATE_PATH = path.resolve(__dirname, "..", "resources", "credentials-template.md");
const REPO_CREDS_TEMPLATE_PATH = path.resolve(
  __dirname,
  "..",
  "..",
  "..",
  "variants",
  "personal",
  "resources",
  "credentials-template.md"
);

const IGNORED_DIRS = new Set(["_templates", "node_modules"]);

const GITIGNORE_START = "# lessons-plugin:start";
const GITIGNORE_END = "# lessons-plugin:end";
const GITIGNORE_BLOCK = [
  GITIGNORE_START,
  "# Local-only credential sidecars & secrets (never commit or publish)",
  "*.local.md",
  "CREDENTIALS*.md",
  "*credentials*.md",
  "*.creds.md",
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  GITIGNORE_END,
].join("\n");

/**
 * Determine whether a filename is a local-only credentials sidecar that must
 * NEVER appear in INDEX.md or SessionStart hooks (in either variant).
 */
export function isCredentialFile(fileName) {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith(".md")) return false;
  return (
    lower.endsWith(".local.md") ||
    lower.endsWith(".creds.md") ||
    lower === "credentials.md" ||
    lower.startsWith("credentials.") ||
    lower.startsWith("credentials-") ||
    lower.startsWith("credentials_") ||
    lower.startsWith("_credentials")
  );
}

/**
 * Strip trailing YAML comments outside quotes and unwrap matching single/double quotes.
 */
function cleanScalar(raw) {
  const s = raw.trim();
  if (!s) return "";

  if (s[0] === '"' || s[0] === "'") {
    const quote = s[0];
    let result = "";
    for (let i = 1; i < s.length; i += 1) {
      if (s[i] === "\\" && i + 1 < s.length && (s[i + 1] === quote || s[i + 1] === "\\")) {
        result += s[i + 1];
        i += 1;
      } else if (s[i] === quote) {
        return result;
      } else {
        result += s[i];
      }
    }
    return s.slice(1);
  }

  const commentIdx = s.indexOf(" #");
  return (commentIdx >= 0 ? s.slice(0, commentIdx) : s).trim();
}

/**
 * Parse a simple YAML inline list such as ["a", "b"] or [a, b].
 */
function parseInlineList(raw) {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let current = "";
  let quote = null;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      if (ch === quote && inner[i - 1] !== "\\") {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ",") {
      const cleaned = cleanScalar(current);
      if (cleaned) items.push(cleaned);
      current = "";
    } else {
      current += ch;
    }
  }
  const tail = cleanScalar(current);
  if (tail) items.push(tail);
  return items;
}

/**
 * Parse YAML frontmatter without external dependencies.
 * Returns { data: Record<string, string | string[]>, body: string, hasFrontmatter: boolean }.
 */
export function parseFrontmatter(markdownText) {
  const normalized = markdownText.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { data: {}, body: normalized, hasFrontmatter: false };
  }
  const endIdx = normalized.indexOf("\n---", 4);
  if (endIdx === -1) {
    return { data: {}, body: normalized, hasFrontmatter: false };
  }
  const afterClose = endIdx + 4;
  if (afterClose < normalized.length && normalized[afterClose] !== "\n") {
    return { data: {}, body: normalized, hasFrontmatter: false };
  }

  const rawYaml = normalized.slice(4, endIdx);
  const body = normalized.slice(afterClose).replace(/^\n+/, "");
  const data = {};
  const lines = rawYaml.split("\n");
  let activeListKey = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;

    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && activeListKey) {
      const item = cleanScalar(listMatch[1]);
      if (item) {
        if (!Array.isArray(data[activeListKey])) data[activeListKey] = [];
        data[activeListKey].push(item);
      }
      continue;
    }

    activeListKey = null;
    const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) continue;

    const key = kvMatch[1].trim();
    const rawVal = kvMatch[2].trim();
    if (!rawVal) {
      data[key] = [];
      activeListKey = key;
    } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      data[key] = parseInlineList(rawVal);
    } else {
      data[key] = cleanScalar(rawVal);
    }
  }

  return { data, body, hasFrontmatter: true };
}

/**
 * Extract fallback title and summary from Markdown body when frontmatter fields are absent.
 */
function extractFallbackMeta(body, fallbackFilename) {
  let title = fallbackFilename.replace(/\.md$/i, "").replace(/[-_]+/g, " ");
  let summary = "";
  let inFence = false;

  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed) continue;

    if (trimmed.startsWith("# ") && !summary) {
      title = trimmed.slice(2).trim();
      continue;
    }
    if (trimmed.startsWith("#")) continue;

    const prose = trimmed.replace(/^>\s*/, "").replace(/^[-*]\s+/, "").trim();
    if (prose && !summary) {
      summary = prose.length > 160 ? `${prose.slice(0, 157)}...` : prose;
      break;
    }
  }

  return { title, summary: summary || "Reusable guide." };
}

/**
 * Convert a relative path to POSIX forward slashes for portable Markdown links.
 */
function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

/**
 * Recursively collect all regular (non-credential) guides under lessonsRoot
 * grouped by top-level topic directory.
 */
export function collectGuides(lessonsRoot) {
  const topics = new Map();
  if (!fs.existsSync(lessonsRoot)) {
    return topics;
  }

  const topEntries = fs.readdirSync(lessonsRoot, { withFileTypes: true });
  for (const entry of topEntries) {
    if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) continue;
    if (!entry.isDirectory()) continue;

    const topicSlug = entry.name;
    const topicDir = path.join(lessonsRoot, topicSlug);
    const guides = [];

    const walk = (dir) => {
      const children = fs.readdirSync(dir, { withFileTypes: true });
      for (const child of children) {
        if (child.name.startsWith(".") || IGNORED_DIRS.has(child.name)) continue;
        const fullPath = path.join(dir, child.name);
        if (child.isDirectory()) {
          walk(fullPath);
        } else if (
          child.isFile() &&
          child.name.toLowerCase().endsWith(".md") &&
          !isCredentialFile(child.name)
        ) {
          const raw = fs.readFileSync(fullPath, "utf8");
          const { data, body, hasFrontmatter } = parseFrontmatter(raw);
          const fallback = extractFallbackMeta(body, child.name);
          const relPath = toPosix(path.relative(lessonsRoot, fullPath));
          const tags = Array.isArray(data.tags)
            ? data.tags
            : typeof data.tags === "string" && data.tags
              ? data.tags.split(",").map((t) => t.trim()).filter(Boolean)
              : [];

          guides.push({
            topic: topicSlug,
            relPath,
            fileName: child.name,
            title: typeof data.title === "string" && data.title ? data.title : fallback.title,
            type: typeof data.type === "string" && data.type ? data.type : "guide",
            tags,
            updated: typeof data.updated === "string" ? data.updated : "",
            summary: typeof data.summary === "string" && data.summary ? data.summary : fallback.summary,
            hasFrontmatter,
          });
        }
      }
    };

    walk(topicDir);

    if (guides.length > 0) {
      guides.sort((a, b) => {
        const aIsReadme = a.relPath.toLowerCase() === `${topicSlug.toLowerCase()}/readme.md`;
        const bIsReadme = b.relPath.toLowerCase() === `${topicSlug.toLowerCase()}/readme.md`;
        if (aIsReadme && !bIsReadme) return -1;
        if (!aIsReadme && bIsReadme) return 1;
        return a.relPath.localeCompare(b.relPath);
      });
      topics.set(topicSlug, guides);
    }
  }

  return new Map([...topics.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

/**
 * Find all local credential sidecar files under lessonsRoot.
 */
export function findCredentialFiles(lessonsRoot) {
  const found = [];
  if (!fs.existsSync(lessonsRoot)) return found;

  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && isCredentialFile(entry.name)) {
        found.push(fullPath);
      }
    }
  };

  walk(lessonsRoot);
  return found.sort();
}

/**
 * Idempotently ensure <Documents>/Lessons/.gitignore ignores local credential files.
 */
export function ensureLessonsGitignore(lessonsRoot) {
  fs.mkdirSync(lessonsRoot, { recursive: true });
  const gitignorePath = path.join(lessonsRoot, ".gitignore");
  let existing = "";
  if (fs.existsSync(gitignorePath)) {
    existing = fs.readFileSync(gitignorePath, "utf8").replace(/\r\n/g, "\n");
  }

  let updated;
  const startIdx = existing.indexOf(GITIGNORE_START);
  const endIdx = existing.indexOf(GITIGNORE_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx).trimEnd();
    const after = existing.slice(endIdx + GITIGNORE_END.length).trimStart();
    updated = [before, GITIGNORE_BLOCK, after].filter(Boolean).join("\n\n") + "\n";
  } else if (existing.trim()) {
    updated = `${existing.trimEnd()}\n\n${GITIGNORE_BLOCK}\n`;
  } else {
    updated = `${GITIGNORE_BLOCK}\n`;
  }

  const changed = existing !== updated;
  if (changed) {
    fs.writeFileSync(gitignorePath, updated, "utf8");
  }
  return { gitignorePath, changed };
}

/**
 * Enforce owner-only 0600 permissions on all credential files (POSIX/macOS/Linux/WSL).
 */
export function secureCredentialPermissions(lessonsRoot, platform = process.platform) {
  const credFiles = findCredentialFiles(lessonsRoot);
  const secured = [];
  const skipped = [];

  for (const filePath of credFiles) {
    if (platform === "win32") {
      skipped.push(filePath);
      continue;
    }
    try {
      const mode = fs.statSync(filePath).mode & 0o777;
      if (mode !== 0o600) {
        fs.chmodSync(filePath, 0o600);
      }
      secured.push(filePath);
    } catch {
      skipped.push(filePath);
    }
  }

  return { total: credFiles.length, secured, skipped };
}

const PLACEHOLDER_RE =
  /(?:<[^>]+>|\$\{[^}]+\}|your[-_ ]?(?:api[-_ ]?key|token|secret|password)|example|placeholder|changeme|dummy|redacted|xxx{2,}|123456)/i;

const SECRET_PATTERNS = [
  { id: "private-key", label: "Private key block", regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  { id: "aws-access-key", label: "AWS Access Key ID", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: "github-token", label: "GitHub token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { id: "google-api-key", label: "Google API key", regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: "slack-token", label: "Slack token", regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { id: "provider-secret-key", label: "API secret key (sk-*)", regex: /\bsk-(?:proj-|live-|test-|ant-)?[A-Za-z0-9_-]{20,}\b/ },
  { id: "jwt-token", label: "JWT token", regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { id: "bearer-token", label: "Bearer auth header", regex: /\bAuthorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/=-]{20,}\b/i },
  {
    id: "inline-secret-assignment",
    label: "Inline password/secret/token value",
    regex: /\b(?:password|passwd|api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}["']?/i,
  },
];

/**
 * Scan regular guides for accidentally leaked secrets.
 * In `redacted` mode, also flags any stray CREDENTIALS.local.md / *.local.md files.
 * In `personal` mode, ignores credential sidecars and also checks .gitignore + 0600 perms.
 */
export function auditSecrets(lessonsRoot, options = {}) {
  const mode = options.mode === "personal" ? "personal" : "redacted";
  const platform = options.platform ?? process.platform;
  const findings = [];

  if (!fs.existsSync(lessonsRoot)) {
    return { mode, findings, scannedFiles: 0 };
  }

  // 1. Scan all regular guides (both modes must keep regular guides 100% secret-free)
  const topicsMap = collectGuides(lessonsRoot);
  let scannedFiles = 0;
  for (const guides of topicsMap.values()) {
    for (const guide of guides) {
      scannedFiles += 1;
      const fullPath = path.join(lessonsRoot, guide.relPath);
      const lines = fs.readFileSync(fullPath, "utf8").replace(/\r\n/g, "\n").split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        if (PLACEHOLDER_RE.test(line)) continue;
        for (const rule of SECRET_PATTERNS) {
          if (rule.regex.test(line)) {
            findings.push({
              severity: "error",
              kind: rule.id,
              file: guide.relPath,
              line: idx + 1,
              message: `Possible ${rule.label} detected in regular guide`,
            });
            break;
          }
        }
      }
    }
  }

  // 2. Credential sidecar checks depend on active variant mode
  const credFiles = findCredentialFiles(lessonsRoot);
  if (mode === "redacted") {
    for (const fullPath of credFiles) {
      findings.push({
        severity: "error",
        kind: "stray-credential-file",
        file: toPosix(path.relative(lessonsRoot, fullPath)),
        line: 0,
        message: "Credential sidecar exists while running in Redacted variant",
      });
    }
  } else {
    const gitignorePath = path.join(lessonsRoot, ".gitignore");
    const gitignoreContent = fs.existsSync(gitignorePath)
      ? fs.readFileSync(gitignorePath, "utf8")
      : "";
    if (!gitignoreContent.includes("*.local.md")) {
      findings.push({
        severity: "warning",
        kind: "missing-gitignore",
        file: ".gitignore",
        line: 0,
        message: "Missing *.local.md rule in Lessons/.gitignore (run --secure-creds)",
      });
    }
    if (platform !== "win32") {
      for (const fullPath of credFiles) {
        try {
          const perm = fs.statSync(fullPath).mode & 0o777;
          if (perm !== 0o600) {
            findings.push({
              severity: "warning",
              kind: "loose-permissions",
              file: toPosix(path.relative(lessonsRoot, fullPath)),
              line: 0,
              message: `Permissions are 0${perm.toString(8)} instead of 0600 (run --secure-creds)`,
            });
          }
        } catch {
          // Ignore stat failures
        }
      }
    }
  }

  return { mode, findings, scannedFiles };
}

/**
 * Render deterministic Markdown content for INDEX.md.
 */
export function renderIndex(topicsMap) {
  let totalGuides = 0;
  let latestUpdate = "";
  for (const guides of topicsMap.values()) {
    totalGuides += guides.length;
    for (const guide of guides) {
      if (guide.updated && guide.updated > latestUpdate) {
        latestUpdate = guide.updated;
      }
    }
  }

  const lines = [
    "# Lessons Knowledge Base Index",
    "",
    "> Auto-generated by `LessonsPlugin`. Do not edit manually; run `node scripts/rebuild_index.mjs` (or `/guides rebuild-index`) after adding or editing guides.",
    "",
    `- **Topics:** ${topicsMap.size}`,
    `- **Guides:** ${totalGuides}`,
  ];
  if (latestUpdate) {
    lines.push(`- **Latest Guide Update:** ${latestUpdate}`);
  }
  lines.push("");

  if (topicsMap.size === 0) {
    lines.push(
      "_No guides saved yet. Run `/guides` after solving a meaningful problem or completing a project to create your first reusable topic guide._",
      ""
    );
    return `${lines.join("\n")}`;
  }

  for (const [topicSlug, guides] of topicsMap.entries()) {
    lines.push(`## ${topicSlug}`, "");
    for (const guide of guides) {
      const tagSuffix = guide.tags.length > 0 ? ` _(tags: ${guide.tags.join(", ")})_` : "";
      lines.push(`- [${guide.title}](${guide.relPath}) \`${guide.type}\` — ${guide.summary}${tagSuffix}`);
    }
    lines.push("");
  }

  return `${lines.join("\n")}`;
}

/**
 * Non-destructively initialize the Lessons knowledge base directory.
 */
export function initLessonsDir(lessonsRoot, options = {}) {
  const opts =
    typeof options === "string" ? { templatePath: options } : options;
  const variant = opts.variant === "personal" ? "personal" : "redacted";
  const templatePath = opts.templatePath ?? DEFAULT_TEMPLATE_PATH;
  const credsTemplatePath =
    opts.credentialsTemplatePath ??
    (fs.existsSync(DEFAULT_CREDS_TEMPLATE_PATH)
      ? DEFAULT_CREDS_TEMPLATE_PATH
      : REPO_CREDS_TEMPLATE_PATH);

  fs.mkdirSync(lessonsRoot, { recursive: true });
  const templatesDir = path.join(lessonsRoot, "_templates");
  fs.mkdirSync(templatesDir, { recursive: true });

  const destTemplate = path.join(templatesDir, "guide-template.md");
  let templateCreated = false;
  if (!fs.existsSync(destTemplate) && fs.existsSync(templatePath)) {
    fs.copyFileSync(templatePath, destTemplate);
    templateCreated = true;
  }

  let credentialsTemplateCreated = false;
  const destCredsTemplate = path.join(templatesDir, "credentials-template.md");
  if (variant === "personal" && !fs.existsSync(destCredsTemplate) && fs.existsSync(credsTemplatePath)) {
    fs.copyFileSync(credsTemplatePath, destCredsTemplate);
    credentialsTemplateCreated = true;
  }

  const gitignoreResult = ensureLessonsGitignore(lessonsRoot);
  const permsResult = secureCredentialPermissions(lessonsRoot);
  const indexResult = rebuildIndex(lessonsRoot);

  return {
    lessonsRoot,
    variant,
    templatePath: destTemplate,
    templateCreated,
    credentialsTemplatePath: destCredsTemplate,
    credentialsTemplateCreated,
    gitignoreChanged: gitignoreResult.changed,
    securedCreds: permsResult.secured.length,
    ...indexResult,
  };
}

/**
 * Rebuild INDEX.md (or check whether it is up to date when checkOnly=true).
 */
export function rebuildIndex(lessonsRoot, options = {}) {
  const checkOnly = Boolean(options.checkOnly);
  const topicsMap = collectGuides(lessonsRoot);
  const rendered = renderIndex(topicsMap);
  const indexPath = path.join(lessonsRoot, "INDEX.md");

  let existing = null;
  if (fs.existsSync(indexPath)) {
    existing = fs.readFileSync(indexPath, "utf8").replace(/\r\n/g, "\n");
  }

  const upToDate = existing === rendered;
  if (!checkOnly) {
    fs.mkdirSync(lessonsRoot, { recursive: true });
    if (!upToDate) {
      fs.writeFileSync(indexPath, rendered, "utf8");
    }
  }

  let guideCount = 0;
  for (const guides of topicsMap.values()) guideCount += guides.length;

  return {
    indexPath,
    topicCount: topicsMap.size,
    guideCount,
    upToDate,
    wrote: !checkOnly && !upToDate,
  };
}

/**
 * Case-insensitive search across regular guides (always excludes credential files).
 */
export function searchGuides(lessonsRoot, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const terms = needle.split(/\s+/).filter(Boolean);
  const topicsMap = collectGuides(lessonsRoot);
  const matches = [];

  for (const guides of topicsMap.values()) {
    for (const guide of guides) {
      const haystack = [
        guide.topic,
        guide.relPath,
        guide.title,
        guide.type,
        guide.summary,
        ...guide.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (terms.every((term) => haystack.includes(term))) {
        matches.push(guide);
      }
    }
  }
  return matches;
}

function parseCliArgs(argv) {
  const args = {
    root: null,
    init: false,
    variant: "redacted",
    check: false,
    resolvePath: false,
    search: null,
    auditSecrets: false,
    mode: "redacted",
    secureCreds: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--root" && i + 1 < argv.length) {
      args.root = argv[++i];
    } else if (token === "--init") {
      args.init = true;
    } else if (token === "--variant" && i + 1 < argv.length) {
      args.variant = argv[++i].toLowerCase();
    } else if (token === "--check") {
      args.check = true;
    } else if (token === "--resolve-path") {
      args.resolvePath = true;
    } else if (token === "--search" && i + 1 < argv.length) {
      args.search = argv[++i];
    } else if (token === "--audit-secrets") {
      args.auditSecrets = true;
    } else if (token === "--mode" && i + 1 < argv.length) {
      args.mode = argv[++i].toLowerCase();
    } else if (token === "--secure-creds") {
      args.secureCreds = true;
    } else if (token === "-h" || token === "--help") {
      args.help = true;
    }
  }
  return args;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "Usage: node rebuild_index.mjs [options]",
        "",
        "Options:",
        "  --root <path>              Override Lessons directory (default: LESSONS_DIR or <Documents>/Lessons)",
        "  --init                     Bootstrap Lessons directory, templates, .gitignore, and INDEX.md",
        "  --variant <redacted|personal> Variant for --init (default: redacted)",
        "  --check                    Verify INDEX.md is up to date without writing (exits 1 if stale)",
        "  --search <query>           Search regular guides by topic, title, tags, or summary",
        "  --audit-secrets            Scan regular guides for leaked secrets (exits 1 if findings exist)",
        "  --mode <redacted|personal> Mode for --audit-secrets (default: redacted)",
        "  --secure-creds             Ensure Lessons/.gitignore and 0600 Unix perms on CREDENTIALS.local.md, then rebuild INDEX.md",
        "  --resolve-path             Print the resolved Lessons directory path and exit",
        "  -h, --help                 Show this help message",
      ].join("\n")
    );
    return;
  }

  const lessonsRoot = resolveLessonsDir({ rootOverride: args.root });

  if (args.resolvePath) {
    console.log(lessonsRoot);
    return;
  }

  if (args.search !== null) {
    const matches = searchGuides(lessonsRoot, args.search);
    if (matches.length === 0) {
      console.log(`No guides found matching "${args.search}" in ${lessonsRoot}`);
      return;
    }
    for (const match of matches) {
      const tags = match.tags.length > 0 ? ` [${match.tags.join(", ")}]` : "";
      console.log(`${match.relPath} (${match.type}) — ${match.title}: ${match.summary}${tags}`);
    }
    return;
  }

  if (args.auditSecrets) {
    const report = auditSecrets(lessonsRoot, { mode: args.mode });
    if (report.findings.length === 0) {
      console.log(
        `Secret audit clean (${report.mode} mode; scanned ${report.scannedFiles} regular guides).`
      );
      return;
    }
    for (const f of report.findings) {
      const loc = f.line > 0 ? `${f.file}:${f.line}` : f.file;
      console.error(`[${f.severity.toUpperCase()}] ${loc} (${f.kind}) — ${f.message}`);
    }
    process.exitCode = 1;
    return;
  }

  if (args.init) {
    const res = initLessonsDir(lessonsRoot, { variant: args.variant });
    console.log(
      `Initialized Lessons KB (${res.variant}) at ${res.lessonsRoot} (${res.topicCount} topics, ${res.guideCount} guides).`
    );
    return;
  }

  if (args.secureCreds) {
    const gi = ensureLessonsGitignore(lessonsRoot);
    const perms = secureCredentialPermissions(lessonsRoot);
    const idx = rebuildIndex(lessonsRoot);
    console.log(
      `Secured credentials (${perms.secured.length}/${perms.total} chmod 0600, .gitignore ${gi.changed ? "updated" : "ok"}) and indexed ${idx.topicCount} topics / ${idx.guideCount} guides.`
    );
    return;
  }

  const res = rebuildIndex(lessonsRoot, { checkOnly: args.check });
  if (args.check) {
    if (!res.upToDate) {
      console.error(`INDEX.md is stale or missing at ${res.indexPath}. Run rebuild_index.mjs to update.`);
      process.exitCode = 1;
    } else {
      console.log(`INDEX.md is up to date (${res.topicCount} topics, ${res.guideCount} guides).`);
    }
    return;
  }

  console.log(
    `${res.wrote ? "Updated" : "Already up to date:"} ${res.indexPath} (${res.topicCount} topics, ${res.guideCount} guides).`
  );
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(fs.realpathSync(process.argv[1])).href === pathToFileURL(fs.realpathSync(__filename)).href;

if (isEntrypoint) {
  main();
}
