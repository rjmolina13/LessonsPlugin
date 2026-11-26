#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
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

const EXCLUDE_FROM_BUNDLE = new Set([
  ".git",
  ".github",
  "tests",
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
 * Compile IDE-specific rule content directly from canonical rules/AGENTS.md.
 */
function compileRule(canonicalRule, format) {
  const body = canonicalRule.trim();
  switch (format) {
    case "cursor-mdc":
      return [
        "---",
        "description: Check ~/Documents/Lessons/INDEX.md before nontrivial work and distill completed projects/milestones into dual AI+human-readable reusable guides via /guides.",
        "alwaysApply: true",
        "---",
        "",
        body,
        "",
      ].join("\n");
    case "windsurf-rule":
      return [
        "---",
        "trigger: always_on",
        "---",
        "",
        body,
        "",
      ].join("\n");
    case "copilot-instructions":
      return [
        "---",
        'applyTo: "**"',
        "---",
        "",
        body,
        "",
      ].join("\n");
    case "kiro-steering":
      return [
        "---",
        "inclusion: always",
        "---",
        "",
        body,
        "",
      ].join("\n");
    case "continue-rule":
      return [
        "---",
        "name: LessonsPlugin Evergreen Guides",
        "description: Check ~/Documents/Lessons/INDEX.md before work and save reusable dual AI+human guides after milestones.",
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

function buildWorkflowPrompt(skillPromptTitle = "Guides") {
  return [
    "---",
    "description: Save, search, audit, or re-index reusable dual AI- and human-readable Markdown guides in ~/Documents/Lessons/.",
    "---",
    "",
    `# ${skillPromptTitle} — LessonsPlugin`,
    "",
    "Load and follow the `guides` skill (`skills/guides/SKILL.md`).",
    "",
    "Default action (`save`): distill verified, reusable learnings from the current session into `<Documents>/Lessons/<topic-slug>/` using clear, natural, complete prose paired with structured YAML frontmatter, redact all secrets, and run `node scripts/rebuild_index.mjs` to update `INDEX.md`.",
    "",
  ].join("\n");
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
 * Install or uninstall LessonsPlugin for a single agent target.
 */
export function applyAgentTarget(agent, options = {}) {
  const scope = options.scope ?? "global";
  const homeDir = options.homeDir ?? os.homedir();
  const projectDir = options.projectDir ?? process.cwd();
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const dryRun = Boolean(options.dryRun);
  const uninstall = Boolean(options.uninstall);
  const repoRoot = options.repoRoot ?? REPO_ROOT;

  const skillSrc = path.join(repoRoot, "skills", "guides");
  const canonicalRule = fs.readFileSync(path.join(repoRoot, "rules", "AGENTS.md"), "utf8");
  const claudeCmdSrc = fs.readFileSync(path.join(repoRoot, "commands", "guides.md"), "utf8");
  const docsDir = resolveDocumentsDir({ platform, homeDir, env });
  const vscodeUserDir = resolveVSCodeUserDir({ platform, homeDir, env });

  const log = [];
  const isGlobal = scope === "global";

  const copySkill = (destSkillDir) => {
    if (uninstall) {
      removePath(destSkillDir, dryRun, log);
    } else {
      copyTree(skillSrc, destSkillDir, dryRun, log);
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
      }
      break;
    }

    case "claude": {
      const base = isGlobal ? path.join(homeDir, ".claude") : path.join(projectDir, ".claude");
      copySkill(path.join(base, "skills", "guides"));
      writeOrRemove(path.join(base, "commands", "guides.md"), claudeCmdSrc);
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
      }
      break;
    }

    case "cursor": {
      const base = isGlobal ? path.join(homeDir, ".cursor") : path.join(projectDir, ".cursor");
      const skillDest = path.join(base, "skills", "guides");
      copySkill(skillDest);
      writeOrRemove(
        path.join(base, "rules", "lessons-guides.mdc"),
        compileRule(canonicalRule, "cursor-mdc")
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
          buildWorkflowPrompt("Guides Workflow")
        );
      } else {
        const wsBase = path.join(projectDir, ".windsurf");
        copySkill(path.join(wsBase, "skills", "guides"));
        writeOrRemove(
          path.join(wsBase, "rules", "lessons-guides.md"),
          compileRule(canonicalRule, "windsurf-rule")
        );
        writeOrRemove(
          path.join(wsBase, "workflows", "guides.md"),
          buildWorkflowPrompt("Guides Workflow")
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
          compileRule(canonicalRule, "copilot-instructions")
        );
        writeOrRemove(
          path.join(vscodeUserDir, "prompts", "guides.prompt.md"),
          buildWorkflowPrompt("Guides Prompt")
        );
      } else {
        const ghDir = path.join(projectDir, ".github");
        copySkill(path.join(ghDir, "skills", "guides"));
        writeOrRemove(
          path.join(ghDir, "instructions", "lessons-guides.instructions.md"),
          compileRule(canonicalRule, "copilot-instructions")
        );
        writeOrRemove(
          path.join(ghDir, "prompts", "guides.prompt.md"),
          buildWorkflowPrompt("Guides Prompt")
        );
      }
      break;
    }

    case "kiro": {
      const kiroBase = isGlobal ? path.join(homeDir, ".kiro") : path.join(projectDir, ".kiro");
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      writeOrRemove(
        path.join(kiroBase, "steering", "lessons-guides.md"),
        compileRule(canonicalRule, "kiro-steering")
      );
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "trae": {
      const traeBase = isGlobal ? path.join(homeDir, ".trae") : path.join(projectDir, ".trae");
      const rulesSubdir = isGlobal ? "user_rules" : "rules";
      writeOrRemove(
        path.join(traeBase, rulesSubdir, "lessons-guides.md"),
        compileRule(canonicalRule, "plain")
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
      writeOrRemove(ruleFile, compileRule(canonicalRule, "plain"));
      const agentsBase = isGlobal ? path.join(homeDir, ".agents") : path.join(projectDir, ".agents");
      copySkill(path.join(agentsBase, "skills", "guides"));
      break;
    }

    case "roo": {
      const rooBase = isGlobal ? path.join(homeDir, ".roo") : path.join(projectDir, ".roo");
      writeOrRemove(
        path.join(rooBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain")
      );
      copySkill(path.join(rooBase, "skills", "guides"));
      break;
    }

    case "kilocode": {
      const kiloBase = isGlobal ? path.join(homeDir, ".kilocode") : path.join(projectDir, ".kilocode");
      writeOrRemove(
        path.join(kiloBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain")
      );
      copySkill(path.join(kiloBase, "skills", "guides"));
      break;
    }

    case "continue": {
      const contBase = isGlobal ? path.join(homeDir, ".continue") : path.join(projectDir, ".continue");
      writeOrRemove(
        path.join(contBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "continue-rule")
      );
      break;
    }

    case "amazonq": {
      writeOrRemove(
        path.join(projectDir, ".amazonq", "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain")
      );
      break;
    }

    case "augment": {
      const augBase = isGlobal ? path.join(homeDir, ".augment") : path.join(projectDir, ".augment");
      writeOrRemove(
        path.join(augBase, "rules", "lessons-guides.md"),
        compileRule(canonicalRule, "plain")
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

function parseCliArgs(argv) {
  const args = {
    agents: ["auto"],
    scope: "global",
    projectDir: process.cwd(),
    lessonsDir: null,
    homeDir: os.homedir(),
    skipInitKb: false,
    dryRun: false,
    uninstall: false,
    listAgents: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if ((token === "--agent" || token === "-a") && i + 1 < argv.length) {
      args.agents = argv[++i]
        .split(",")
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);
    } else if ((token === "--scope" || token === "-s") && i + 1 < argv.length) {
      args.scope = argv[++i].toLowerCase();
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
    } else if (token === "--list-agents") {
      args.listAgents = true;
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
        "LessonsPlugin Cross-IDE & Cross-OS Installer",
        "",
        "Usage: node scripts/install.mjs [options]",
        "",
        "Options:",
        "  --agent <list>       Target agent(s): auto, all, or comma-separated list",
        "  --scope <mode>       global (default) or project",
        "  --project-dir <dir>  Target project root for project-scoped installs",
        "  --lessons-dir <dir>  Override <Documents>/Lessons bootstrap directory",
        "  --skip-init-kb       Do not bootstrap <Documents>/Lessons/",
        "  --dry-run            Preview planned file actions without writing",
        "  --uninstall          Remove LessonsPlugin files and marked rule blocks",
        "  --list-agents        List all supported AI IDEs and agents",
        "  -h, --help           Show this help message",
      ].join("\n")
    );
    return;
  }

  if (args.listAgents) {
    console.log(SUPPORTED_AGENTS.join("\n"));
    return;
  }

  if (args.scope !== "global" && args.scope !== "project") {
    console.error(`Invalid --scope "${args.scope}". Use "global" or "project".`);
    process.exitCode = 1;
    return;
  }

  let targets = [];
  if (args.agents.includes("all")) {
    targets = [...SUPPORTED_AGENTS];
  } else if (args.agents.includes("auto")) {
    targets = detectInstalledAgents({ homeDir: args.homeDir });
    if (targets.length === 0) {
      console.log(
        "No global AI IDE config directories detected automatically. Specify --agent <name> (run --list-agents to view all 20 targets)."
      );
      return;
    }
  } else {
    targets = args.agents;
  }

  for (const agent of targets) {
    const actions = applyAgentTarget(agent, {
      scope: args.scope,
      homeDir: args.homeDir,
      projectDir: args.projectDir,
      dryRun: args.dryRun,
      uninstall: args.uninstall,
    });
    console.log(`[${agent}] (${args.scope}):`);
    for (const line of actions) {
      console.log(`  - ${line}`);
    }
  }

  if (!args.uninstall && !args.skipInitKb) {
    const lessonsRoot = resolveLessonsDir({
      rootOverride: args.lessonsDir,
      homeDir: args.homeDir,
    });
    if (args.dryRun) {
      console.log(`[kb] [dry-run] bootstrap ${lessonsRoot}`);
    } else {
      const kb = initLessonsDir(lessonsRoot);
      console.log(
        `[kb] ready at ${kb.lessonsRoot} (${kb.topicCount} topics, ${kb.guideCount} guides)`
      );
    }
  }
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(fs.realpathSync(process.argv[1])).href === pathToFileURL(fs.realpathSync(__filename)).href;

if (isEntrypoint) {
  main();
}
