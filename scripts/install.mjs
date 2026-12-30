#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import readline from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  resolveDocumentsDir,
  resolveLessonsDir,
  resolveVSCodeUserDir,
} from "../skills/guides/scripts/paths.mjs";
import { initLessonsDir } from "../skills/guides/scripts/rebuild_index.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const MARKER_START = "<!-- lessons-plugin:start -->";
const MARKER_END = "<!-- lessons-plugin:end -->";

export const SUPPORTED_VARIANTS = ["redacted", "personal"];

export const VARIANT_METADATA = {
  redacted: {
    id: "redacted",
    displayName: "LessonsPlugin (Redacted)",
    shortLabel: "Redacted",
    tagline: "Strips all user auth, API keys, tokens, cookies, and credentials (safe to share/sync).",
    description:
      "Cross-IDE, cross-OS evergreen Markdown knowledge base in ~/Documents/Lessons/ with strict secret redaction, SessionStart index recall, and /guides slash command.",
  },
  personal: {
    id: "personal",
    displayName: "LessonsPlugin (Personal)",
    shortLabel: "Personal",
    tagline:
      "Keeps regular guides secret-free and stores topic auth/credentials in per-topic CREDENTIALS.local.md (gitignored, 0600 perms, excluded from INDEX/SessionStart).",
    description:
      "Cross-IDE, cross-OS evergreen Markdown knowledge base in ~/Documents/Lessons/ with isolated per-topic CREDENTIALS.local.md support, SessionStart index recall, and /guides slash command.",
  },
};

const EXCLUDE_FROM_BUNDLE = new Set([
  ".git",
  ".github",
  "docs",
  "tests",
  "variants",
  "node_modules",
  ".DS_Store",
  "Thumbs.db",
]);

const EXCLUDE_FROM_ANTIGRAVITY = new Set([
  ...EXCLUDE_FROM_BUNDLE,
  ".claude-plugin",
  "commands",
  "hooks",
  "gemini-extension.json",
  "install.sh",
  "install.ps1",
  "scripts",
]);

export const SUPPORTED_AGENTS = [
  "antigravity",
  "claude",
  "gemini",
  "cursor",
  "windsurf",
  "copilot",
  "kiro",
  "trae",
  "zed",
  "junie",
  "cline",
  "roo",
  "kilocode",
  "continue",
  "amazonq",
  "augment",
  "codex",
  "opencode",
  "goose",
  "aider",
];

function copyDirRecursive(src, dest, excludeTopLevel = new Set()) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    if (excludeTopLevel.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function writeTextFile(filePath, content, dryRun, log) {
  log.push(`${dryRun ? "[dry-run] write" : "wrote"} ${filePath}`);
  if (dryRun) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content.replace(/\r\n/g, "\n"), "utf8");
}

function copyTree(src, dest, dryRun, log, excludeTop = new Set()) {
  log.push(`${dryRun ? "[dry-run] copy" : "copied"} ${dest}`);
  if (dryRun) return;
  if (fs.existsSync(dest)) {
    fs.rmSync(dest, { recursive: true, force: true });
  }
  copyDirRecursive(src, dest, excludeTop);
}

function removePath(targetPath, dryRun, log) {
  if (!fs.existsSync(targetPath)) return;
  log.push(`${dryRun ? "[dry-run] remove" : "removed"} ${targetPath}`);
  if (dryRun) return;
  fs.rmSync(targetPath, { recursive: true, force: true });
}

/**
 * Load variant-specific rule, skill, and optional credentials template content.
 */
export function loadVariantAssets(variant, repoRoot = REPO_ROOT) {
  if (!SUPPORTED_VARIANTS.includes(variant)) {
    throw new Error(
      `Unsupported variant "${variant}". Supported variants: ${SUPPORTED_VARIANTS.join(", ")}`
    );
  }
  const variantDir = path.join(repoRoot, "variants", variant);
  const rulePath = path.join(variantDir, "AGENTS.md");
  const skillPath = path.join(variantDir, "SKILL.md");
  const credsTemplatePath = path.join(variantDir, "resources", "credentials-template.md");

  return {
    variant,
    meta: VARIANT_METADATA[variant],
    ruleContent: fs.readFileSync(
      fs.existsSync(rulePath) ? rulePath : path.join(repoRoot, "rules", "AGENTS.md"),
      "utf8"
    ),
    skillContent: fs.readFileSync(
      fs.existsSync(skillPath) ? skillPath : path.join(repoRoot, "skills", "guides", "SKILL.md"),
      "utf8"
    ),
    credentialsTemplatePath: fs.existsSync(credsTemplatePath) ? credsTemplatePath : null,
  };
}

/**
 * Idempotently upsert a marked section inside a shared Markdown rule file.
 */
export function upsertMarkedBlock(filePath, body, dryRun, log) {
  const block = `${MARKER_START}\n${body.trim()}\n${MARKER_END}\n`;
  let existing = "";
  if (fs.existsSync(filePath)) {
    existing = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  }

  let updated;
  const startIdx = existing.indexOf(MARKER_START);
  const endIdx = existing.indexOf(MARKER_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx).trimEnd();
    const after = existing.slice(endIdx + MARKER_END.length).trimStart();
    updated = [before, block.trimEnd(), after].filter(Boolean).join("\n\n") + "\n";
  } else if (existing.trim()) {
    updated = `${existing.trimEnd()}\n\n${block}`;
  } else {
    updated = block;
  }

  writeTextFile(filePath, updated, dryRun, log);
}

/**
 * Remove only the LessonsPlugin marked block from a shared Markdown file.
 */
export function removeMarkedBlock(filePath, dryRun, log) {
  if (!fs.existsSync(filePath)) return;
  const existing = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  const startIdx = existing.indexOf(MARKER_START);
  const endIdx = existing.indexOf(MARKER_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return;

  const before = existing.slice(0, startIdx).trimEnd();
  const after = existing.slice(endIdx + MARKER_END.length).trimStart();
  const remaining = [before, after].filter(Boolean).join("\n\n");

  if (!remaining.trim()) {
    removePath(filePath, dryRun, log);
  } else {
    writeTextFile(filePath, `${remaining}\n`, dryRun, log);
  }
}

/**
 * Compile IDE-specific rule content directly from the selected variant's canonical AGENTS.md.
 */
function compileRule(canonicalRule, format, variant) {
  const body = canonicalRule.trim();
  const desc =
    variant === "personal"
      ? "Check ~/Documents/Lessons/INDEX.md before nontrivial work, distill reusable dual AI+human guides via /guides, and store topic auth/creds only in per-topic CREDENTIALS.local.md."
      : "Check ~/Documents/Lessons/INDEX.md before nontrivial work and distill completed projects/milestones into secret-free, dual AI+human reusable guides via /guides.";

  switch (format) {
    case "cursor-mdc":
      return ["---", `description: ${desc}`, "alwaysApply: true", "---", "", body, ""].join("\n");
    case "windsurf-rule":
      return ["---", "trigger: always_on", "---", "", body, ""].join("\n");
    case "copilot-instructions":
      return ["---", 'applyTo: "**"', "---", "", body, ""].join("\n");
    case "kiro-steering":
      return ["---", "inclusion: always", "---", "", body, ""].join("\n");
    case "continue-rule":
      return [
        "---",
        `name: ${VARIANT_METADATA[variant].displayName}`,
        `description: ${desc}`,
        "alwaysApply: true",
        "---",
        "",
        body,
        "",
      ].join("\n");
    default:
      return `${body}\n`;
  }
}

function buildWorkflowPrompt(skillPromptTitle, variant) {
  const tail =
    variant === "personal"
      ? "Default action (`save`): distill verified, reusable learnings from the current session into `<Documents>/Lessons/<topic-slug>/` (keeping regular guides 100% secret-free), store any topic-related auth or credentials only inside `<topic-slug>/CREDENTIALS.local.md`, and run `node scripts/rebuild_index.mjs --secure-creds` to update `INDEX.md`."
      : "Default action (`save`): distill verified, reusable learnings from the current session into `<Documents>/Lessons/<topic-slug>/` using clear, natural, complete prose paired with structured YAML frontmatter, strictly redact all secrets/auth, and run `node scripts/rebuild_index.mjs` to update `INDEX.md`.";

  return [
    "---",
    `description: Save, search, audit, or re-index reusable dual AI- and human-readable Markdown guides in ~/Documents/Lessons/ (${VARIANT_METADATA[variant].shortLabel} variant).`,
    "---",
    "",
    `# ${skillPromptTitle} — ${VARIANT_METADATA[variant].displayName}`,
    "",
    "Load and follow the `guides` skill (`skills/guides/SKILL.md`).",
    "",
    tail,
    "",
  ].join("\n");
}

function buildClaudeCommand(variant) {
  const body =
    variant === "personal"
      ? "If no arguments were provided, default to `save`: distill reusable knowledge from this conversation into `~/Documents/Lessons/<topic-slug>/` (regular guides stay secret-free), store any topic-related auth/creds only inside `<topic-slug>/CREDENTIALS.local.md`, and run `node scripts/rebuild_index.mjs --secure-creds`."
      : "If no arguments were provided, default to `save`: distill reusable knowledge from this conversation into `~/Documents/Lessons/<topic-slug>/`, keep every guide both AI- and human-readable (clear natural prose + YAML frontmatter), strictly redact all secrets/auth, and rebuild `INDEX.md`.";

  return [
    "---",
    `description: Save, search, audit, or re-index reusable dual AI- and human-readable Markdown guides in ~/Documents/Lessons/ (${VARIANT_METADATA[variant].shortLabel} variant).`,
    'argument-hint: "[save | search <query> | audit | rebuild-index | <topic>]"',
    "---",
    "",
    "Load and follow the `guides` skill (`skills/guides/SKILL.md`) for the user's arguments: `$ARGUMENTS`.",
    "",
    body,
    "",
  ].join("\n");
}

function buildGeminiCommandToml(variant) {
  const body =
    variant === "personal"
      ? "If no arguments were given, default to `save`: distill reusable knowledge from this session into `~/Documents/Lessons/<topic-slug>/` (regular guides stay secret-free), store topic-related auth/creds only inside `<topic-slug>/CREDENTIALS.local.md`, and run `rebuild_index.mjs --secure-creds`."
      : "If no arguments were given, default to `save`: distill reusable knowledge from this session into `~/Documents/Lessons/<topic-slug>/` using clear, natural, complete prose paired with structured YAML frontmatter, strictly redact all secrets/auth, and run `rebuild_index.mjs` to update `INDEX.md`.";

  return [
    'name = "guides"',
    `description = "Save, search, audit, or re-index reusable dual AI- and human-readable Markdown guides in ~/Documents/Lessons/ (${VARIANT_METADATA[variant].shortLabel} variant)."`,
    'prompt = """',
    "Load and follow the `guides` skill (`skills/guides/SKILL.md`) with arguments: {{args}}",
    "",
    body,
    '"""',
    "",
  ].join("\n");
}

/**
 * Compile a variant-specific copy of the self-contained skills/guides directory.
 */
function installSkillWithVariant(skillSrc, destSkillDir, assets, dryRun, log) {
  copyTree(skillSrc, destSkillDir, dryRun, log);
  writeTextFile(path.join(destSkillDir, "SKILL.md"), assets.skillContent, dryRun, log);

  const destCredsTpl = path.join(destSkillDir, "resources", "credentials-template.md");
  if (assets.variant === "personal" && assets.credentialsTemplatePath) {
    const credsContent = fs.readFileSync(assets.credentialsTemplatePath, "utf8");
    writeTextFile(destCredsTpl, credsContent, dryRun, log);
  } else {
    removePath(destCredsTpl, dryRun, log);
  }
}

/**
 * Non-destructively merge or remove a Cursor sessionStart hook entry in hooks.json.
 */
function syncCursorHooks(hooksJsonPath, hookScriptPath, uninstall, dryRun, log) {
  const normalizedScript = hookScriptPath.split(path.sep).join("/");
  const command = `node "${normalizedScript}" --format cursor`;

  let data = { version: 1, hooks: {} };
  if (fs.existsSync(hooksJsonPath)) {
    try {
      data = JSON.parse(fs.readFileSync(hooksJsonPath, "utf8"));
      if (!data.hooks || typeof data.hooks !== "object") data.hooks = {};
    } catch {
      if (uninstall) return;
      data = { version: 1, hooks: {} };
    }
  } else if (uninstall) {
    return;
  }

  const list = Array.isArray(data.hooks.sessionStart) ? data.hooks.sessionStart : [];
  const filtered = list.filter(
    (entry) => !(entry && typeof entry.command === "string" && entry.command.includes("session_start_index.mjs"))
  );

  if (uninstall) {
    if (filtered.length === list.length) return;
    if (filtered.length > 0) {
      data.hooks.sessionStart = filtered;
    } else {
      delete data.hooks.sessionStart;
    }
    writeTextFile(hooksJsonPath, `${JSON.stringify(data, null, 2)}\n`, dryRun, log);
    return;
  }

  filtered.push({ command });
  data.hooks.sessionStart = filtered;
  writeTextFile(hooksJsonPath, `${JSON.stringify(data, null, 2)}\n`, dryRun, log);
}

/**
 * Detect which supported AI IDEs/agents appear to be installed on this machine.
 */
export function detectInstalledAgents(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const detected = [];

  const checks = [
    ["antigravity", [path.join(homeDir, ".gemini", "config")]],
    ["claude", [path.join(homeDir, ".claude")]],
    ["gemini", [path.join(homeDir, ".gemini", "extensions")]],
    ["cursor", [path.join(homeDir, ".cursor")]],
    ["windsurf", [path.join(homeDir, ".codeium", "windsurf")]],
    ["copilot", [path.join(homeDir, ".copilot"), resolveVSCodeUserDir({ platform, homeDir, env })]],
    ["kiro", [path.join(homeDir, ".kiro")]],
    ["trae", [path.join(homeDir, ".trae")]],
    ["zed", [path.join(homeDir, ".config", "zed")]],
    ["roo", [path.join(homeDir, ".roo")]],
    ["kilocode", [path.join(homeDir, ".kilocode")]],
    ["continue", [path.join(homeDir, ".continue")]],
    ["augment", [path.join(homeDir, ".augment")]],
    ["codex", [path.join(homeDir, ".codex")]],
    ["opencode", [path.join(homeDir, ".config", "opencode")]],
    ["goose", [path.join(homeDir, ".config", "goose")]],
  ];

  for (const [agent, dirs] of checks) {
    if (dirs.some((d) => fs.existsSync(d))) {
      detected.push(agent);
    }
  }
  return detected;
}

/**
 * Install or uninstall LessonsPlugin for a single agent target using the selected variant.
 */
export function applyAgentTarget(agent, options = {}) {
  const variant = options.variant ?? "redacted";
  const scope = options.scope ?? "global";
  const homeDir = options.homeDir ?? os.homedir();
  const projectDir = options.projectDir ?? process.cwd();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const dryRun = Boolean(options.dryRun);
  const uninstall = Boolean(options.uninstall);
  const repoRoot = options.repoRoot ?? REPO_ROOT;

  const assets = loadVariantAssets(variant, repoRoot);
  const skillSrc = path.join(repoRoot, "skills", "guides");
  const canonicalRule = assets.ruleContent;
  const docsDir = resolveDocumentsDir({ platform, homeDir, env });
  const vscodeUserDir = resolveVSCodeUserDir({ platform, homeDir, env });

  const log = [];
  const isGlobal = scope === "global";

  const copySkill = (destSkillDir) => {
    if (uninstall) {
      removePath(destSkillDir, dryRun, log);
    } else {
      installSkillWithVariant(skillSrc, destSkillDir, assets, dryRun, log);
    }
  };

  const writeOrRemove = (destFile, content) => {
    if (uninstall) {
      removePath(destFile, dryRun, log);
    } else {
      writeTextFile(destFile, content, dryRun, log);
    }
  };

  const upsertOrRemove = (destFile, content) => {
    if (uninstall) {
      removeMarkedBlock(destFile, dryRun, log);
    } else {
      upsertMarkedBlock(destFile, content, dryRun, log);
    }
  };

  switch (agent) {
    case "antigravity": {
      const dest = isGlobal
        ? path.join(homeDir, ".gemini", "config", "plugins", "lessons-plugin")
        : path.join(projectDir, ".agents", "plugins", "lessons-plugin");
      if (uninstall) {
        removePath(dest, dryRun, log);
      } else {
        copyTree(repoRoot, dest, dryRun, log, EXCLUDE_FROM_ANTIGRAVITY);
        const baseManifest = JSON.parse(
          fs.readFileSync(path.join(repoRoot, "plugin.json"), "utf8")
        );
        const compiledManifest = {
          ...baseManifest,
          displayName: assets.meta.displayName,
          description: assets.meta.description,
        };
        writeTextFile(
          path.join(dest, "plugin.json"),
          `${JSON.stringify(compiledManifest, null, 2)}\n`,
          dryRun,
          log
        );
        writeTextFile(path.join(dest, "rules", "AGENTS.md"), canonicalRule, dryRun, log);
        writeTextFile(
          path.join(dest, "skills", "guides", "SKILL.md"),
          assets.skillContent,
          dryRun,
          log
        );
        const destCredsTpl = path.join(
          dest,
          "skills",
          "guides",
          "resources",
          "credentials-template.md"
        );
        if (variant === "personal" && assets.credentialsTemplatePath) {
          writeTextFile(
            destCredsTpl,
            fs.readFileSync(assets.credentialsTemplatePath, "utf8"),
            dryRun,
            log
          );
        } else {
          removePath(destCredsTpl, dryRun, log);
        }
      }
      break;
    }

    case "claude": {
      const base = isGlobal ? path.join(homeDir, ".claude") : path.join(projectDir, ".claude");
      copySkill(path.join(base, "skills", "guides"));
      writeOrRemove(path.join(base, "commands", "guides.md"), buildClaudeCommand(variant));
      const claudeMd = isGlobal ? path.join(base, "CLAUDE.md") : path.join(projectDir, "CLAUDE.md");
      upsertOrRemove(claudeMd, canonicalRule);
      break;
    }

    case "gemini": {
      const dest = isGlobal
        ? path.join(homeDir, ".gemini", "extensions", "lessons-plugin")
        : path.join(projectDir, ".gemini", "extensions", "lessons-plugin");
      if (uninstall) {
        removePath(dest, dryRun, log);
      } else {
        copyTree(repoRoot, dest, dryRun, log, EXCLUDE_FROM_BUNDLE);
        const baseExt = JSON.parse(
          fs.readFileSync(path.join(repoRoot, "gemini-extension.json"), "utf8")
        );
        writeTextFile(
          path.join(dest, "gemini-extension.json"),
          `${JSON.stringify({ ...baseExt, description: assets.meta.description }, null, 2)}\n`,
          dryRun,
          log
        );
        writeTextFile(path.join(dest, "rules", "AGENTS.md"), canonicalRule, dryRun, log);
        writeTextFile(
          path.join(dest, "skills", "guides", "SKILL.md"),
          assets.skillContent,
          dryRun,
          log
        );
        writeTextFile(
          path.join(dest, "commands", "guides.toml"),
          buildGeminiCommandToml(variant),
          dryRun,
          log
        );
        const destCredsTpl = path.join(
          dest,
          "skills",
          "guides",
          "resources",
          "credentials-template.md"
        );
        if (variant === "personal" && assets.credentialsTemplatePath) {
          writeTextFile(
            destCredsTpl,
            fs.readFileSync(assets.credentialsTemplatePath, "utf8"),
            dryRun,
            log
          );
        } else {
          removePath(destCredsTpl, dryRun, log);
        }
      }
      break;
    }

    case "cursor": {
      const base = isGlobal ? path.join(homeDir, ".cursor") : path.join(projectDir, ".cursor");
      const skillDest = path.join(base, "skills", "guides");
      copySkill(skillDest);
      writeOrRemove(
        path.join(base, "rules", "lessons-guides.mdc"),
        compileRule(canonicalRule, "cursor-mdc", variant)
      );
      syncCursorHooks(
        path.join(base, "hooks.json"),
        path.join(skillDest, "scripts", "session_start_index.mjs"),
        uninstall,
        dryRun,
        log
      );
      break;
    }

    case "windsurf": {
      if (isGlobal) {
        const wsBase = path.join(homeDir, ".codeium", "windsurf");
        copySkill(path.join(wsBase, "skills", "guides"));
        upsertOrRemove(path.join(wsBase, "memories", "global_rules.md"), canonicalRule);
        writeOrRemove(
          path.join(wsBase, "global_workflows", "guides.md"),
          buildWorkflowPrompt("Guides Workflow", variant)
        );
      } else {
        const wsBase = path.join(projectDir, ".windsurf");
        copySkill(path.join(wsBase, "skills", "guides"));
        writeOrRemove(
          path.join(wsBase, "rules", "lessons-guides.md"),
          compileRule(canonicalRule, "windsurf-rule", variant)
        );
        writeOrRemove(
          path.join(wsBase, "workflows", "guides.md"),
          buildWorkflowPrompt("Guides Workflow", variant)
        );
      }
      break;
    }

    case "copilot": {
      if (isGlobal) {
        const copilotDir = path.join(homeDir, ".copilot");
        copySkill(path.join(copilotDir, "skills", "guides"));
        writeOrRemove(
          path.join(copilotDir, "instructions", "lessons-guides.instructions.md"),
          compileRule(canonicalRule, "copilot-instructions", variant)
        );
        writeOrRemove(
          path.join(vscodeUserDir, "prompts", "guides.prompt.md"),
          buildWorkflowPrompt("Guides Prompt", variant)
        );
      } else {
        const ghDir = path.join(projectDir, ".github");
        copySkill(path.join(ghDir, "skills", "guides"));
        writeOrRemove(
          path.join(ghDir, "instructions", "lessons-guides.instructions.md"),
          compileRule(canonicalRule, "copilot-instructions", variant)
        );
        writeOrRemove(
          path.join(ghDir, "prompts", "guides.prompt.md"),
          buildWorkflowPrompt("Guides Prompt", variant)
        );
      }
      break;
    }

    case "kiro": {
      const kiroBase = isGlobal ? path.join(homeDir, ".kiro") : path.join(projectDir, ".kiro");
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      writeOrRemove(
        path.join(kiroBase, "steering", "lessons-guides.md"),
        compileRule(canonicalRule, "kiro-steering", variant)
      );
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "trae": {
      const traeBase = isGlobal ? path.join(homeDir, ".trae") : path.join(projectDir, ".trae");
      const rulesSubdir = isGlobal ? "user_rules" : "rules";
      writeOrRemove(
        path.join(traeBase, rulesSubdir, "lessons-guides.md"),
        compileRule(canonicalRule, "plain", variant)
      );
      copySkill(path.join(traeBase, "skills", "guides"));
      break;
    }

    case "zed": {
      const targetRule = isGlobal
        ? path.join(homeDir, ".config", "zed", "AGENTS.md")
        : path.join(projectDir, ".rules");
      upsertOrRemove(targetRule, canonicalRule);
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "junie": {
      const junieDir = path.join(projectDir, ".junie");
      upsertOrRemove(path.join(junieDir, "AGENTS.md"), canonicalRule);
      upsertOrRemove(path.join(junieDir, "guidelines.md"), canonicalRule);
      break;
    }

    case "cline": {
      const ruleFile = isGlobal
        ? path.join(docsDir, "Cline", "Rules", "lessons-guides.md")
        : path.join(projectDir, ".clinerules", "lessons-guides.md");
      writeOrRemove(ruleFile, compileRule(canonicalRule, "plain", variant));
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "roo": {
      const rooBase = isGlobal ? path.join(homeDir, ".roo") : path.join(projectDir, ".roo");
      writeOrRemove(
        path.join(rooBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain", variant)
      );
      copySkill(path.join(rooBase, "skills", "guides"));
      break;
    }

    case "kilocode": {
      const kiloBase = isGlobal ? path.join(homeDir, ".kilocode") : path.join(projectDir, ".kilocode");
      writeOrRemove(
        path.join(kiloBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain", variant)
      );
      copySkill(path.join(kiloBase, "skills", "guides"));
      break;
    }

    case "continue": {
      const contBase = isGlobal ? path.join(homeDir, ".continue") : path.join(projectDir, ".continue");
      writeOrRemove(
        path.join(contBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "continue-rule", variant)
      );
      break;
    }

    case "amazonq": {
      writeOrRemove(
        path.join(projectDir, ".amazonq", "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain", variant)
      );
      break;
    }

    case "augment": {
      const augBase = isGlobal ? path.join(homeDir, ".augment") : path.join(projectDir, ".augment");
      writeOrRemove(
        path.join(augBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain", variant)
      );
      break;
    }

    case "codex": {
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      const ruleFile = isGlobal
        ? path.join(homeDir, ".codex", "AGENTS.md")
        : path.join(projectDir, "AGENTS.md");
      upsertOrRemove(ruleFile, canonicalRule);
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "opencode": {
      const ocBase = isGlobal
        ? path.join(homeDir, ".config", "opencode")
        : path.join(projectDir, ".opencode");
      const ruleFile = isGlobal ? path.join(ocBase, "AGENTS.md") : path.join(projectDir, "AGENTS.md");
      upsertOrRemove(ruleFile, canonicalRule);
      copySkill(path.join(ocBase, "skills", "guides"));
      break;
    }

    case "goose": {
      if (isGlobal) {
        copySkill(path.join(homeDir, ".config", "goose", "skills", "guides"));
        copySkill(path.join(homeDir, ".agents", "skills", "guides"));
      } else {
        upsertOrRemove(path.join(projectDir, ".goosehints"), canonicalRule);
        copySkill(path.join(projectDir, ".agents", "skills", "guides"));
      }
      break;
    }

    case "aider": {
      upsertOrRemove(path.join(projectDir, "CONVENTIONS.md"), canonicalRule);
      break;
    }

    default:
      throw new Error(`Unsupported agent "${agent}". Supported: ${SUPPORTED_AGENTS.join(", ")}`);
  }

  return log;
}

export function parseCliArgs(argv) {
  const args = {
    variant: null,
    agents: null,
    scope: null,
    projectDir: process.cwd(),
    lessonsDir: null,
    homeDir: os.homedir(),
    skipInitKb: false,
    dryRun: false,
    uninstall: false,
    interactive: false,
    yes: false,
    listAgents: false,
    listVariants: false,
    version: false,
    help: false,
    hadFlags: argv.length > 0,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--variant" && i + 1 < argv.length) {
      args.variant = argv[++i].trim().toLowerCase();
    } else if ((token === "--agent" || token === "-a") && i + 1 < argv.length) {
      args.agents = argv[++i]
        .split(",")
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);
    } else if ((token === "--scope" || token === "-s") && i + 1 < argv.length) {
      args.scope = argv[++i].trim().toLowerCase();
    } else if (token === "--project-dir" && i + 1 < argv.length) {
      args.projectDir = path.resolve(argv[++i]);
    } else if (token === "--lessons-dir" && i + 1 < argv.length) {
      args.lessonsDir = argv[++i];
    } else if (token === "--home" && i + 1 < argv.length) {
      args.homeDir = path.resolve(argv[++i]);
    } else if (token === "--skip-init-kb") {
      args.skipInitKb = true;
    } else if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--uninstall") {
      args.uninstall = true;
    } else if (token === "--interactive" || token === "-i") {
      args.interactive = true;
    } else if (token === "--yes" || token === "-y") {
      args.yes = true;
    } else if (token === "--list-agents") {
      args.listAgents = true;
    } else if (token === "--list-variants") {
      args.listVariants = true;
    } else if (token === "--version") {
      args.version = true;
    } else if (token === "-h" || token === "--help") {
      args.help = true;
    }
  }
  return args;
}

/**
 * Parse a user's interactive agent selection string (numbers, names, "auto", or "all").
 */
export function parseAgentSelection(input, detectedAgents) {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === "auto" || trimmed === "detected") {
    return detectedAgents.length > 0 ? [...detectedAgents] : [];
  }
  if (trimmed === "all") {
    return [...SUPPORTED_AGENTS];
  }
  const chosen = [];
  for (const part of trimmed.split(/[,\s]+/).filter(Boolean)) {
    const num = Number.parseInt(part, 10);
    if (Number.isInteger(num) && String(num) === part && num >= 1 && num <= SUPPORTED_AGENTS.length) {
      const name = SUPPORTED_AGENTS[num - 1];
      if (!chosen.includes(name)) chosen.push(name);
    } else if (SUPPORTED_AGENTS.includes(part)) {
      if (!chosen.includes(part)) chosen.push(part);
    } else {
      throw new Error(`Unknown agent selection "${part}".`);
    }
  }
  return chosen;
}

function printPersonalSecurityNotice() {
  console.log("");
  console.log("========================================================================");
  console.log("  SECURITY NOTICE — LessonsPlugin (Personal) Variant");
  console.log("========================================================================");
  console.log("  The Personal variant stores topic-related credentials, tokens, and");
  console.log("  auth details in plaintext local Markdown files named:");
  console.log("    <Documents>/Lessons/<topic-slug>/CREDENTIALS.local.md");
  console.log("");
  console.log("  Built-in guardrails:");
  console.log("    - Regular guides remain 100% secret-free.");
  console.log("    - INDEX.md and SessionStart hooks ALWAYS exclude CREDENTIALS.local.md.");
  console.log("    - <Documents>/Lessons/.gitignore automatically ignores *.local.md.");
  console.log("    - Unix/macOS permissions are locked to owner-only (0600).");
  console.log("    - AI reads CREDENTIALS.local.md only on demand when auth is needed.");
  console.log("");
  console.log("  Risks to understand before enabling:");
  console.log("    - Once an AI agent reads a secret into context, indirect prompt");
  console.log("      injection or provider/session logs can expose that secret.");
  console.log("    - Never sync CREDENTIALS.local.md to public repositories or shared");
  console.log("      unencrypted cloud folders.");
  console.log("========================================================================");
  console.log("");
}

function buildReproducibleCommand(config) {
  const parts = ["node scripts/install.mjs"];
  if (config.uninstall) {
    parts.push("--uninstall");
  } else {
    parts.push(`--variant ${config.variant}`);
  }
  parts.push(`--agent ${config.agents.join(",")}`);
  parts.push(`--scope ${config.scope}`);
  if (config.scope === "project") {
    parts.push(`--project-dir "${config.projectDir}"`);
  }
  if (config.lessonsDir) {
    parts.push(`--lessons-dir "${config.lessonsDir}"`);
  }
  if (config.skipInitKb) {
    parts.push("--skip-init-kb");
  }
  if (config.dryRun) {
    parts.push("--dry-run");
  }
  if (!config.uninstall && config.variant === "personal") {
    parts.push("--yes");
  }
  return parts.join(" ");
}

async function runInteractiveWizard(args) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log("");
    console.log("LessonsPlugin Interactive Installer (Cross-IDE & Cross-OS)");
    console.log("----------------------------------------------------------");

    // 1. Variant selection (skipped if --uninstall)
    let variant = args.variant;
    if (!args.uninstall && !variant) {
      console.log("");
      console.log("1) Choose LessonsPlugin variant:");
      console.log(`   [1] Redacted (Recommended) — ${VARIANT_METADATA.redacted.tagline}`);
      console.log(`   [2] Personal               — ${VARIANT_METADATA.personal.tagline}`);
      while (!variant) {
        const answer = (await rl.question("Select variant [1/2] (default: 1): ")).trim().toLowerCase();
        if (!answer || answer === "1" || answer === "redacted") {
          variant = "redacted";
        } else if (answer === "2" || answer === "personal") {
          variant = "personal";
        } else {
          console.log('Please enter "1" (redacted) or "2" (personal).');
        }
      }
    }
    variant = variant ?? "redacted";

    // Explicit security confirmation for Personal variant
    if (!args.uninstall && variant === "personal" && !args.yes) {
      printPersonalSecurityNotice();
      const confirmSec = (
        await rl.question("Accept local credential storage risks and continue with Personal variant? [y/N]: ")
      )
        .trim()
        .toLowerCase();
      if (confirmSec !== "y" && confirmSec !== "yes") {
        console.log("Cancelled. Re-run with --variant redacted for the zero-secrets edition.");
        return null;
      }
    }

    // 2. Target AI IDE(s) / Agent(s)
    const detected = detectInstalledAgents({ homeDir: args.homeDir });
    let agents = args.agents;
    if (!agents || args.interactive) {
      console.log("");
      console.log("2) Choose target AI IDE(s) / coding agent(s):");
      if (detected.length > 0) {
        console.log(`   Detected on this machine: ${detected.join(", ")}`);
      } else {
        console.log("   No global AI IDE config directories auto-detected.");
      }
      SUPPORTED_AGENTS.forEach((name, idx) => {
        const tag = detected.includes(name) ? " *" : "";
        const num = String(idx + 1).padStart(2, " ");
        process.stdout.write(`   ${num}. ${name}${tag}${(idx + 1) % 4 === 0 ? "\n" : "  "}`);
      });
      if (SUPPORTED_AGENTS.length % 4 !== 0) console.log("");

      const defaultHint = detected.length > 0 ? "auto (detected)" : "antigravity";
      while (!agents || agents.length === 0) {
        const raw = await rl.question(
          `Enter numbers/names comma-separated, "auto", or "all" (default: ${defaultHint}): `
        );
        if (!raw.trim() && detected.length === 0) {
          agents = ["antigravity"];
          break;
        }
        try {
          const parsed = parseAgentSelection(raw, detected);
          if (parsed.length === 0) {
            console.log("No agents selected. Enter one or more numbers/names or \"all\".");
          } else {
            agents = parsed;
          }
        } catch (err) {
          console.log(err.message);
        }
      }
    }

    // 3. Scope
    let scope = args.scope;
    let projectDir = args.projectDir;
    if (!scope || args.interactive) {
      console.log("");
      console.log("3) Choose installation scope:");
      console.log("   [1] global  (Recommended — machine-wide across all projects)");
      console.log("   [2] project (installs inside a specific repository)");
      while (!scope) {
        const answer = (await rl.question("Select scope [1/2] (default: 1): ")).trim().toLowerCase();
        if (!answer || answer === "1" || answer === "global") {
          scope = "global";
        } else if (answer === "2" || answer === "project") {
          scope = "project";
        } else {
          console.log('Please enter "1" (global) or "2" (project).');
        }
      }
      if (scope === "project") {
        const customProj = (
          await rl.question(`Target project directory (default: ${projectDir}): `)
        ).trim();
        if (customProj) projectDir = path.resolve(customProj);
      }
    }

    // 4. Knowledge base bootstrap path
    let lessonsDir = args.lessonsDir;
    let skipInitKb = args.skipInitKb;
    if (!args.uninstall && !skipInitKb && (!args.hadFlags || args.interactive)) {
      const resolvedDefault = resolveLessonsDir({
        rootOverride: lessonsDir,
        homeDir: args.homeDir,
      });
      console.log("");
      console.log("4) Knowledge Base directory:");
      const kbInput = (
        await rl.question(
          `Lessons path (Enter for "${resolvedDefault}", or type custom path / "skip"): `
        )
      ).trim();
      if (kbInput.toLowerCase() === "skip") {
        skipInitKb = true;
      } else if (kbInput) {
        lessonsDir = kbInput;
      }
    }

    // 5. Final confirmation summary
    const resolvedKb = resolveLessonsDir({ rootOverride: lessonsDir, homeDir: args.homeDir });
    console.log("");
    console.log("Planned configuration:");
    console.log(`  Action  : ${args.uninstall ? "uninstall" : "install / update"}`);
    if (!args.uninstall) {
      console.log(`  Variant : ${VARIANT_METADATA[variant].displayName} (--variant ${variant})`);
    }
    console.log(`  Agents  : ${agents.join(", ")}`);
    console.log(`  Scope   : ${scope}${scope === "project" ? ` (${projectDir})` : ""}`);
    if (!args.uninstall) {
      console.log(`  KB Path : ${skipInitKb ? "(skip bootstrap)" : resolvedKb}`);
    }
    if (args.dryRun) {
      console.log("  Mode    : DRY RUN (no files written)");
    }

    if (!args.yes) {
      const go = (await rl.question("Proceed? [Y/n]: ")).trim().toLowerCase();
      if (go === "n" || go === "no") {
        console.log("Cancelled.");
        return null;
      }
    }

    return {
      ...args,
      variant,
      agents,
      scope,
      projectDir,
      lessonsDir,
      skipInitKb,
    };
  } finally {
    rl.close();
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));

  if (args.version) {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    console.log(`LessonsPlugin v${pkg.version}`);
    return;
  }

  if (args.help) {
    console.log(
      [
        "LessonsPlugin Cross-IDE & Cross-OS Installer (Interactive + CLI)",
        "",
        "Usage:",
        "  node scripts/install.mjs                 # Launch interactive wizard (in TTY)",
        "  node scripts/install.mjs [options]       # Run non-interactively with CLI flags",
        "",
        "Options:",
        "  --variant <name>     Plugin variant: redacted (default, zero secrets) or personal (per-topic CREDENTIALS.local.md)",
        "  --agent, -a <list>   Target agent(s): auto, all, or comma-separated list",
        "  --scope, -s <mode>   global (default) or project",
        "  --project-dir <dir>  Target project root for project-scoped installs",
        "  --lessons-dir <dir>  Override <Documents>/Lessons bootstrap directory",
        "  --skip-init-kb       Do not bootstrap <Documents>/Lessons/",
        "  --interactive, -i    Force interactive wizard prompts",
        "  --yes, -y            Accept defaults and confirm Personal-mode security notice non-interactively",
        "  --dry-run            Preview planned file actions without writing",
        "  --uninstall          Remove LessonsPlugin files and marked rule blocks",
        "  --list-variants      List available plugin variants and exit",
        "  --list-agents        List all 20 supported AI IDEs/agents and exit",
        "  --version            Print LessonsPlugin version and exit",
        "  -h, --help           Show this help message",
      ].join("\n")
    );
    return;
  }

  if (args.listVariants) {
    for (const id of SUPPORTED_VARIANTS) {
      console.log(`${id.padEnd(10)} — ${VARIANT_METADATA[id].displayName}: ${VARIANT_METADATA[id].tagline}`);
    }
    return;
  }

  if (args.listAgents) {
    console.log(SUPPORTED_AGENTS.join("\n"));
    return;
  }

  if (args.variant && !SUPPORTED_VARIANTS.includes(args.variant)) {
    console.error(
      `Invalid --variant "${args.variant}". Supported variants: ${SUPPORTED_VARIANTS.join(", ")}.`
    );
    process.exitCode = 1;
    return;
  }

  if (args.scope && args.scope !== "global" && args.scope !== "project") {
    console.error(`Invalid --scope "${args.scope}". Use "global" or "project".`);
    process.exitCode = 1;
    return;
  }

  const isInteractiveTty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const needsWizard =
    args.interactive ||
    (isInteractiveTty &&
      !args.yes &&
      (!args.hadFlags || (!args.uninstall && !args.variant) || !args.agents));

  let config = { ...args };

  if (needsWizard) {
    if (!isInteractiveTty) {
      console.error("Error: --interactive requires an interactive TTY terminal.");
      process.exitCode = 1;
      return;
    }
    const wizardResult = await runInteractiveWizard(args);
    if (!wizardResult) return;
    config = wizardResult;
  } else {
    config.variant = config.variant ?? "redacted";
    config.scope = config.scope ?? "global";
    config.agents = config.agents ?? ["auto"];

    // Security consent gate for Personal variant when not using full wizard
    if (!config.uninstall && config.variant === "personal" && !config.yes) {
      if (isInteractiveTty) {
        printPersonalSecurityNotice();
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try {
          const confirm = (
            await rl.question(
              "Accept local credential storage risks and continue with Personal variant? [y/N]: "
            )
          )
            .trim()
            .toLowerCase();
          if (confirm !== "y" && confirm !== "yes") {
            console.log("Cancelled.");
            return;
          }
        } finally {
          rl.close();
        }
      } else {
        console.error(
          "Refusing to install Personal variant non-interactively without explicit confirmation. Re-run with --variant personal --yes (or use --variant redacted)."
        );
        process.exitCode = 1;
        return;
      }
    }
  }

  // Expand "all" / "auto" agent selectors
  let targets = [];
  if (config.agents.includes("all")) {
    targets = [...SUPPORTED_AGENTS];
  } else if (config.agents.includes("auto")) {
    targets = detectInstalledAgents({ homeDir: config.homeDir });
    if (targets.length === 0) {
      console.log(
        "No global AI IDE config directories detected automatically. Specify --agent <name> (run --list-agents to view all 20 targets)."
      );
      return;
    }
  } else {
    targets = config.agents;
  }

  for (const agent of targets) {
    const actions = applyAgentTarget(agent, {
      variant: config.variant,
      scope: config.scope,
      homeDir: config.homeDir,
      projectDir: config.projectDir,
      dryRun: config.dryRun,
      uninstall: config.uninstall,
    });
    const variantLabel = config.uninstall ? "uninstall" : config.variant;
    console.log(`[${agent}] (${config.scope}, ${variantLabel}):`);
    for (const line of actions) {
      console.log(`  - ${line}`);
    }
  }

  if (!config.uninstall && !config.skipInitKb) {
    const lessonsRoot = resolveLessonsDir({
      rootOverride: config.lessonsDir,
      homeDir: config.homeDir,
    });
    if (config.dryRun) {
      console.log(`[kb] [dry-run] bootstrap (${config.variant}) ${lessonsRoot}`);
    } else {
      const assets = loadVariantAssets(config.variant, REPO_ROOT);
      const kb = initLessonsDir(lessonsRoot, {
        variant: config.variant,
        credentialsTemplatePath: assets.credentialsTemplatePath ?? undefined,
      });
      console.log(
        `[kb] ready (${kb.variant}) at ${kb.lessonsRoot} (${kb.topicCount} topics, ${kb.guideCount} guides)`
      );
    }
  }

  if (needsWizard) {
    console.log("");
    console.log("Equivalent non-interactive command:");
    console.log(
      `  ${buildReproducibleCommand({ ...config, agents: targets })}`
    );
  }
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(fs.realpathSync(process.argv[1])).href === pathToFileURL(fs.realpathSync(__filename)).href;

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  });
}
