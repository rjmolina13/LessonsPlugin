#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveLessonsDir } from "./paths.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_TEMPLATE_PATH = path.resolve(__dirname, "..", "resources", "guide-template.md");

const IGNORED_DIRS = new Set(["_templates", "node_modules"]);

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
 * Recursively collect all guides under lessonsRoot grouped by top-level topic directory.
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
        } else if (child.isFile() && child.name.toLowerCase().endsWith(".md")) {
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
export function initLessonsDir(lessonsRoot, templatePath = DEFAULT_TEMPLATE_PATH) {
  fs.mkdirSync(lessonsRoot, { recursive: true });
  const templatesDir = path.join(lessonsRoot, "_templates");
  fs.mkdirSync(templatesDir, { recursive: true });

  const destTemplate = path.join(templatesDir, "guide-template.md");
  let templateCreated = false;
  if (!fs.existsSync(destTemplate) && fs.existsSync(templatePath)) {
    fs.copyFileSync(templatePath, destTemplate);
    templateCreated = true;
  }

  const indexResult = rebuildIndex(lessonsRoot);
  return {
    lessonsRoot,
    templatePath: destTemplate,
    templateCreated,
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
 * Case-insensitive search across topic slugs, titles, tags, summaries, and paths.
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
    check: false,
    resolvePath: false,
    search: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--root" && i + 1 < argv.length) {
      args.root = argv[++i];
    } else if (token === "--init") {
      args.init = true;
    } else if (token === "--check") {
      args.check = true;
    } else if (token === "--resolve-path") {
      args.resolvePath = true;
    } else if (token === "--search" && i + 1 < argv.length) {
      args.search = argv[++i];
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
        "  --root <path>     Override Lessons directory (default: LESSONS_DIR or <Documents>/Lessons)",
        "  --init            Bootstrap Lessons directory, _templates/guide-template.md, and INDEX.md",
        "  --check           Verify INDEX.md is up to date without writing (exits 1 if stale)",
        "  --search <query>  Search guides by topic, title, tags, or summary",
        "  --resolve-path    Print the resolved Lessons directory path and exit",
        "  -h, --help        Show this help message",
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

  if (args.init) {
    const res = initLessonsDir(lessonsRoot);
    console.log(
      `Initialized Lessons KB at ${res.lessonsRoot} (${res.topicCount} topics, ${res.guideCount} guides).`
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
