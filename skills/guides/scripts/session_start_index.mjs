#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveLessonsDir } from "./paths.mjs";
import { collectGuides } from "./rebuild_index.mjs";

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_MAX_CHARS = 5000;

/**
 * Detect which AI harness invoked the hook from its stdin JSON payload.
 */
export function detectFormat(requestedFormat, stdinPayload) {
  if (requestedFormat && requestedFormat !== "auto") {
    return requestedFormat;
  }
  if (stdinPayload && typeof stdinPayload === "object") {
    // Antigravity uses camelCase protojson fields (conversationId, artifactDirectoryPath, hookEventName)
    if (
      "conversationId" in stdinPayload ||
      "artifactDirectoryPath" in stdinPayload ||
      "workspacePaths" in stdinPayload
    ) {
      return "antigravity";
    }
    // Cursor hooks send cursor_version or workspace_roots
    if ("cursor_version" in stdinPayload || "workspace_roots" in stdinPayload) {
      return "cursor";
    }
    // Claude Code & Gemini CLI use snake_case session_id / hook_event_name
    if ("session_id" in stdinPayload || "hook_event_name" in stdinPayload) {
      return "claude";
    }
  }
  return "antigravity";
}

/**
 * Build a compact topic-level overview when INDEX.md exceeds maxChars.
 */
export function buildCompactTopicOverview(lessonsRoot, maxChars = DEFAULT_MAX_CHARS) {
  const topicsMap = collectGuides(lessonsRoot);
  if (topicsMap.size === 0) return "";

  let totalGuides = 0;
  for (const guides of topicsMap.values()) totalGuides += guides.length;

  const lines = [
    `Lessons KB Overview (${lessonsRoot}) — ${topicsMap.size} topics, ${totalGuides} guides (index compacted for startup budget).`,
    "Read INDEX.md or run `node skills/guides/scripts/rebuild_index.mjs --search <query>` to locate specific guides on demand:",
    "",
  ];

  const moreLine = `- ...and more topics (inspect ${path.join(lessonsRoot, "INDEX.md")})`;

  for (const [topicSlug, guides] of topicsMap.entries()) {
    const tagCounts = new Map();
    for (const g of guides) {
      for (const t of g.tags) {
        tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      }
    }
    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([tag]) => tag);
    const tagPart = topTags.length > 0 ? ` — tags: ${topTags.join(", ")}` : "";
    const entryLine = `- ${topicSlug}/ (${guides.length} ${guides.length === 1 ? "guide" : "guides"})${tagPart}`;
    const currentLen = lines.join("\n").length;
    if (currentLen + 1 + entryLine.length + 1 + moreLine.length > maxChars) {
      if (currentLen + 1 + moreLine.length <= maxChars) {
        lines.push(moreLine);
      }
      break;
    }
    lines.push(entryLine);
  }

  const output = lines.join("\n");
  return output.length > maxChars ? output.slice(0, maxChars) : output;
}

/**
 * Build the startup context text from INDEX.md (returns "" if missing or empty of guides).
 */
export function buildStartupContext(lessonsRoot, maxChars = DEFAULT_MAX_CHARS) {
  const indexPath = path.join(lessonsRoot, "INDEX.md");
  if (!fs.existsSync(indexPath)) {
    return "";
  }

  const raw = fs.readFileSync(indexPath, "utf8").replace(/\r\n/g, "\n").trim();
  if (!raw || raw.includes("- **Guides:** 0")) {
    return "";
  }

  const header = `Reusable Lessons Knowledge Base (${lessonsRoot}):\nRead individual guide files only when relevant to the user's request.\n\n`;
  if (header.length + raw.length <= maxChars) {
    return `${header}${raw}`;
  }

  return buildCompactTopicOverview(lessonsRoot, maxChars);
}

/**
 * Format the startup context into the target harness's expected output contract.
 */
export function formatHookOutput(format, contextText) {
  if (!contextText) {
    return format === "plain" ? "" : "{}";
  }

  switch (format) {
    case "antigravity":
      return JSON.stringify({
        injectSteps: [
          {
            systemMessage: {
              systemMessage: contextText,
            },
          },
        ],
      });
    case "claude":
    case "gemini":
      return JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: contextText,
        },
      });
    case "cursor":
      return JSON.stringify({
        additional_context: contextText,
        continue: true,
      });
    case "plain":
      return contextText;
    default:
      return JSON.stringify({
        injectSteps: [
          {
            systemMessage: {
              systemMessage: contextText,
            },
          },
        ],
      });
  }
}

function parseCliArgs(argv) {
  const args = {
    format: "auto",
    root: null,
    maxChars: DEFAULT_MAX_CHARS,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--format" && i + 1 < argv.length) {
      args.format = argv[++i];
    } else if (token === "--root" && i + 1 < argv.length) {
      args.root = argv[++i];
    } else if (token === "--max-chars" && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 200) {
        args.maxChars = parsed;
      }
    }
  }
  return args;
}

function readStdinSafe() {
  try {
    if (process.stdin.isTTY) return null;
    const raw = fs.readFileSync(0, "utf8").replace(/\r\n/g, "\n").trim();
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function main() {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const stdinPayload = readStdinSafe();
    const format = detectFormat(args.format, stdinPayload);
    const lessonsRoot = resolveLessonsDir({ rootOverride: args.root });
    const contextText = buildStartupContext(lessonsRoot, args.maxChars);
    const output = formatHookOutput(format, contextText);
    if (output) {
      process.stdout.write(`${output}\n`);
    }
  } catch {
    // Fail-open guarantee: never crash or block an agent session startup
    process.stdout.write("{}\n");
  }
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(fs.realpathSync(process.argv[1])).href === pathToFileURL(fs.realpathSync(__filename)).href;

if (isEntrypoint) {
  main();
}
