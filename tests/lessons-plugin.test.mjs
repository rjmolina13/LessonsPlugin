import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  resolveDocumentsDir,
  resolveLessonsDir,
  resolveVSCodeUserDir,
} from "../skills/guides/scripts/paths.mjs";
import {
  collectGuides,
  initLessonsDir,
  parseFrontmatter,
  rebuildIndex,
  searchGuides,
} from "../skills/guides/scripts/rebuild_index.mjs";
import {
  buildStartupContext,
  detectFormat,
  formatHookOutput,
} from "../skills/guides/scripts/session_start_index.mjs";
import {
  SUPPORTED_AGENTS,
  applyAgentTarget,
  detectInstalledAgents,
  removeMarkedBlock,
  upsertMarkedBlock,
} from "../scripts/install.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTempDir(prefix = "lessons-plugin-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("all plugin manifests and hook configs are valid JSON and conform to Antigravity schema", () => {
  const jsonFiles = [
    "plugin.json",
    "hooks.json",
    "gemini-extension.json",
    "package.json",
    ".claude-plugin/plugin.json",
    ".claude-plugin/marketplace.json",
    "hooks/hooks.json",
  ];

  for (const rel of jsonFiles) {
    const full = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing manifest: ${rel}`);
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(full, "utf8")), `Invalid JSON in ${rel}`);
  }

  const agyManifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));
  const allowedTopKeys = new Set([
    "name",
    "displayName",
    "version",
    "description",
    "logo",
    "suggestedPrompts",
    "author",
    "homepage",
    "repository",
    "disabled",
  ]);
  for (const key of Object.keys(agyManifest)) {
    assert.ok(allowedTopKeys.has(key), `Unexpected top-level key in plugin.json: ${key}`);
  }
  assert.match(agyManifest.name, /^[a-z0-9-]+$/);
  assert.equal(agyManifest.displayName, "LessonsPlugin");
  assert.equal(agyManifest.suggestedPrompts.length, 3);
  assert.ok(fs.existsSync(path.join(REPO_ROOT, agyManifest.logo)), "Logo asset must exist");

  const rulePath = path.join(REPO_ROOT, "rules", "AGENTS.md");
  assert.ok(fs.statSync(rulePath).size < 24000, "rules/AGENTS.md must stay well below 24 KB limit");
  assert.ok(!fs.existsSync(path.join(REPO_ROOT, "rules", "GEMINI.md")), "Do not duplicate rules/GEMINI.md");
});

test("paths.mjs resolves Linux XDG, macOS, Windows standard & OneDrive, and VS Code user dirs", () => {
  // Explicit override & env var priority
  assert.equal(
    resolveLessonsDir({
      rootOverride: "/custom/kb",
      env: { LESSONS_DIR: "/env/kb" },
      platform: "linux",
      homeDir: "/home/alice",
    }),
    "/custom/kb"
  );
  assert.equal(
    resolveLessonsDir({
      env: { LESSONS_DIR: "~/Vault/Lessons" },
      platform: "linux",
      homeDir: "/home/alice",
    }),
    "/home/alice/Vault/Lessons"
  );

  // Linux localized XDG_DOCUMENTS_DIR
  const fakeLinuxFs = {
    existsSync: () => false,
    readFileSync: (p) => {
      if (String(p).endsWith("user-dirs.dirs")) {
        return 'XDG_DOCUMENTS_DIR="$HOME/Dokumente"\n';
      }
      throw new Error("ENOENT");
    },
  };
  assert.equal(
    resolveDocumentsDir({
      platform: "linux",
      homeDir: "/home/hans",
      env: {},
      fsImpl: fakeLinuxFs,
    }),
    "/home/hans/Dokumente"
  );

  // Windows OneDrive fallback when standard Documents does not exist
  const fakeWinFs = {
    existsSync: (p) => p === "C:\\Users\\Sam\\OneDrive\\Documents",
    readdirSync: () => [{ name: "OneDrive", isDirectory: () => true }],
  };
  assert.equal(
    resolveDocumentsDir({
      platform: "win32",
      homeDir: "C:\\Users\\Sam",
      env: { OneDrive: "C:\\Users\\Sam\\OneDrive" },
      fsImpl: fakeWinFs,
    }),
    "C:\\Users\\Sam\\OneDrive\\Documents"
  );

  // macOS default
  assert.equal(
    resolveLessonsDir({ platform: "darwin", homeDir: "/Users/dev", env: {} }),
    "/Users/dev/Documents/Lessons"
  );

  // VS Code User dir across all 3 OSes
  assert.equal(
    resolveVSCodeUserDir({
      platform: "win32",
      homeDir: "C:\\Users\\Sam",
      env: { APPDATA: "C:\\Users\\Sam\\AppData\\Roaming" },
    }),
    "C:\\Users\\Sam\\AppData\\Roaming\\Code\\User"
  );
  assert.equal(
    resolveVSCodeUserDir({ platform: "darwin", homeDir: "/Users/dev", env: {} }),
    "/Users/dev/Library/Application Support/Code/User"
  );
  assert.equal(
    resolveVSCodeUserDir({ platform: "linux", homeDir: "/home/dev", env: {} }),
    "/home/dev/.config/Code/User"
  );
});

test("parseFrontmatter handles inline lists, multiline lists, quotes, CRLF, and fallback", () => {
  const inlineDoc = [
    "---",
    'title: "Fixing Bridge DNS #1" # trailing comment',
    "topic: docker-networking",
    'type: "troubleshooting" # comment ignored',
    'tags: ["docker", "dns", "linux"]',
    'updated: "2026-11-27"',
    'summary: "Fixes intermittent container DNS timeouts."',
    "---",
    "",
    "# Body Heading",
  ].join("\r\n");

  const parsed = parseFrontmatter(inlineDoc);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.data.title, "Fixing Bridge DNS #1");
  assert.equal(parsed.data.type, "troubleshooting");
  assert.deepEqual(parsed.data.tags, ["docker", "dns", "linux"]);

  const multiDoc = [
    "---",
    "title: Storage Permissions",
    "tags:",
    "  - linux",
    '  - "exfat"',
    "---",
    "",
    "# Storage",
  ].join("\n");
  const parsedMulti = parseFrontmatter(multiDoc);
  assert.deepEqual(parsedMulti.data.tags, ["linux", "exfat"]);

  const noFm = "# Plain Note\n\nThis note has no frontmatter.\n";
  const parsedNoFm = parseFrontmatter(noFm);
  assert.equal(parsedNoFm.hasFrontmatter, false);
});

test("rebuild_index.mjs bootstraps, indexes deterministically, checks staleness, and searches", () => {
  const tmp = makeTempDir("lessons-kb-");
  try {
    const initRes = initLessonsDir(tmp);
    assert.equal(initRes.topicCount, 0);
    assert.equal(initRes.guideCount, 0);
    assert.ok(fs.existsSync(path.join(tmp, "_templates", "guide-template.md")));
    assert.ok(fs.existsSync(path.join(tmp, "INDEX.md")));

    // Hidden directories and _templates must be ignored
    fs.mkdirSync(path.join(tmp, ".git"), { recursive: true });
    fs.writeFileSync(path.join(tmp, ".git", "ignored.md"), "# Ignored\n", "utf8");

    // Add two topic dirs, including README.md sorting and missing-frontmatter fallback
    fs.mkdirSync(path.join(tmp, "docker-networking"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "docker-networking", "z-dns.md"),
      [
        "---",
        'title: "Bridge DNS Timeouts"',
        "topic: docker-networking",
        "type: troubleshooting",
        'tags: ["docker", "dns"]',
        'updated: "2026-11-26"',
        'summary: "Resolve systemd-resolved stub timeouts."',
        "---",
        "# Bridge DNS Timeouts",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "docker-networking", "README.md"),
      [
        "---",
        'title: "Docker Networking Overview"',
        "topic: docker-networking",
        "type: reference",
        'tags: ["docker"]',
        'updated: "2026-11-27"',
        'summary: "Core Docker networking recipes."',
        "---",
        "# Docker Networking Overview",
      ].join("\n"),
      "utf8"
    );

    fs.mkdirSync(path.join(tmp, "linux-storage"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "linux-storage", "exfat-tips.md"),
      "# ExFAT Mount Tips\n\nAlways specify uid and gid in fstab for exfat volumes.\n",
      "utf8"
    );

    // Check detects stale INDEX.md before rebuild
    const stale = rebuildIndex(tmp, { checkOnly: true });
    assert.equal(stale.upToDate, false);

    // Rebuild and verify ordering + idempotency
    const built = rebuildIndex(tmp);
    assert.equal(built.topicCount, 2);
    assert.equal(built.guideCount, 3);
    assert.equal(built.wrote, true);

    const checkFresh = rebuildIndex(tmp, { checkOnly: true });
    assert.equal(checkFresh.upToDate, true);

    const indexText = fs.readFileSync(path.join(tmp, "INDEX.md"), "utf8");
    const readmePos = indexText.indexOf("docker-networking/README.md");
    const dnsPos = indexText.indexOf("docker-networking/z-dns.md");
    assert.ok(readmePos > 0 && dnsPos > readmePos, "README.md must appear first inside topic");
    assert.ok(indexText.includes("ExFAT Mount Tips"), "Missing-frontmatter guide uses heading fallback");
    assert.ok(!indexText.includes("ignored.md"), "Hidden dirs must be ignored");
    assert.ok(!indexText.includes("guide-template.md"), "_templates must be ignored");

    // Search works across tags, titles, and topics
    const hits = searchGuides(tmp, "docker dns");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].relPath, "docker-networking/z-dns.md");

    const topicsMap = collectGuides(tmp);
    assert.deepEqual([...topicsMap.keys()], ["docker-networking", "linux-storage"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("session_start_index.mjs adapts formats, handles empty KB, enforces cap, and fails open", () => {
  // Format auto-detection
  assert.equal(detectFormat("auto", { conversationId: "abc" }), "antigravity");
  assert.equal(detectFormat("auto", { session_id: "abc", hook_event_name: "SessionStart" }), "claude");
  assert.equal(detectFormat("auto", { cursor_version: "1.0" }), "cursor");
  assert.equal(detectFormat("gemini", { conversationId: "abc" }), "gemini");

  const tmp = makeTempDir("lessons-hook-");
  try {
    // Empty KB returns "{}"
    initLessonsDir(tmp);
    assert.equal(buildStartupContext(tmp, 5000), "");
    assert.equal(formatHookOutput("antigravity", ""), "{}");
    assert.equal(formatHookOutput("claude", ""), "{}");

    // Normal KB injects full index in harness-specific JSON
    fs.mkdirSync(path.join(tmp, "git-workflows"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "git-workflows", "worktrees.md"),
      "---\ntitle: Git Worktrees\ntopic: git-workflows\ntype: how-to\ntags: [git]\nupdated: 2026-11-27\nsummary: Parallel branches cleanly.\n---\n",
      "utf8"
    );
    rebuildIndex(tmp);

    const ctx = buildStartupContext(tmp, 5000);
    assert.ok(ctx.includes("Git Worktrees"));

    const agyOut = JSON.parse(formatHookOutput("antigravity", ctx));
    assert.ok(agyOut.injectSteps[0].systemMessage.systemMessage.includes("Git Worktrees"));

    const claudeOut = JSON.parse(formatHookOutput("claude", ctx));
    assert.equal(claudeOut.hookSpecificOutput.hookEventName, "SessionStart");
    assert.ok(claudeOut.hookSpecificOutput.additionalContext.includes("Git Worktrees"));

    const cursorOut = JSON.parse(formatHookOutput("cursor", ctx));
    assert.equal(cursorOut.continue, true);
    assert.ok(cursorOut.additional_context.includes("Git Worktrees"));

    // Oversized KB collapses below maxChars
    for (let i = 0; i < 60; i += 1) {
      const slug = `topic-${String(i).padStart(2, "0")}`;
      fs.mkdirSync(path.join(tmp, slug), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, slug, "guide.md"),
        `---\ntitle: Guide Number ${i}\ntopic: ${slug}\ntype: reference\ntags: [tag-a, tag-b]\nupdated: 2026-11-27\nsummary: ${"Detailed explanation text ".repeat(5)}\n---\n`,
        "utf8"
      );
    }
    rebuildIndex(tmp);
    const compacted = buildStartupContext(tmp, 1200);
    assert.ok(compacted.length <= 1200, `Expected <= 1200 chars, got ${compacted.length}`);
    assert.ok(compacted.includes("compacted for startup budget"));

    // End-to-end CLI invocation with stdin JSON
    const scriptPath = path.join(REPO_ROOT, "skills", "guides", "scripts", "session_start_index.mjs");
    const stdout = execFileSync(process.execPath, [scriptPath, "--root", tmp], {
      input: JSON.stringify({ conversationId: "test-123", hookEventName: "SessionStart" }),
      encoding: "utf8",
    });
    const parsedCli = JSON.parse(stdout);
    assert.ok(parsedCli.injectSteps[0].systemMessage.systemMessage.includes("Lessons KB"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("install.mjs installs, preserves sibling config, and cleanly uninstalls across all 20 agents", () => {
  const tmpHome = makeTempDir("lessons-home-");
  const tmpProj = makeTempDir("lessons-proj-");
  try {
    // Seed an existing Cursor hook and existing AGENTS.md content to verify non-destructive merge
    fs.mkdirSync(path.join(tmpHome, ".cursor"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, ".cursor", "hooks.json"),
      JSON.stringify({ version: 1, hooks: { sessionStart: [{ command: "echo existing" }] } }, null, 2),
      "utf8"
    );
    fs.writeFileSync(path.join(tmpProj, "AGENTS.md"), "# Existing Project Rules\n", "utf8");

    // Dry-run writes nothing
    const dryLog = applyAgentTarget("antigravity", {
      scope: "global",
      homeDir: tmpHome,
      projectDir: tmpProj,
      dryRun: true,
    });
    assert.ok(dryLog.length > 0);
    assert.ok(!fs.existsSync(path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin")));

    // Install every supported agent in both global and project scopes
    for (const agent of SUPPORTED_AGENTS) {
      applyAgentTarget(agent, { scope: "global", homeDir: tmpHome, projectDir: tmpProj });
      applyAgentTarget(agent, { scope: "project", homeDir: tmpHome, projectDir: tmpProj });
    }

    // Spot-check key generated outputs
    assert.ok(fs.existsSync(path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin", "plugin.json")));
    assert.ok(!fs.existsSync(path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin", "tests")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".cursor", "rules", "lessons-guides.mdc")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".windsurf", "rules", "lessons-guides.md")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".github", "instructions", "lessons-guides.instructions.md")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".kiro", "steering", "lessons-guides.md")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".junie", "guidelines.md")));
    assert.ok(fs.existsSync(path.join(tmpProj, ".clinerules", "lessons-guides.md")));

    // Existing Cursor hook must be preserved alongside LessonsPlugin hook
    const cursorHooks = JSON.parse(fs.readFileSync(path.join(tmpHome, ".cursor", "hooks.json"), "utf8"));
    assert.equal(cursorHooks.hooks.sessionStart.length, 2);

    // Detection should find installed agents
    const detected = detectInstalledAgents({ homeDir: tmpHome });
    assert.ok(detected.includes("antigravity"));
    assert.ok(detected.includes("cursor"));
    assert.ok(detected.includes("claude"));

    // Idempotent marked block upsert preserves existing content
    const projAgentsBefore = fs.readFileSync(path.join(tmpProj, "AGENTS.md"), "utf8");
    assert.ok(projAgentsBefore.includes("# Existing Project Rules"));
    assert.ok(projAgentsBefore.includes("<!-- lessons-plugin:start -->"));
    upsertMarkedBlock(path.join(tmpProj, "AGENTS.md"), "Updated body", false, []);
    const projAgentsAfter = fs.readFileSync(path.join(tmpProj, "AGENTS.md"), "utf8");
    assert.equal(projAgentsAfter.split("<!-- lessons-plugin:start -->").length - 1, 1);

    // Uninstall all 20 agents and confirm clean rollback
    for (const agent of SUPPORTED_AGENTS) {
      applyAgentTarget(agent, { scope: "global", homeDir: tmpHome, projectDir: tmpProj, uninstall: true });
      applyAgentTarget(agent, { scope: "project", homeDir: tmpHome, projectDir: tmpProj, uninstall: true });
    }
    assert.ok(!fs.existsSync(path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin")));
    assert.ok(!fs.existsSync(path.join(tmpProj, ".cursor", "rules", "lessons-guides.mdc")));

    const cursorHooksAfter = JSON.parse(fs.readFileSync(path.join(tmpHome, ".cursor", "hooks.json"), "utf8"));
    assert.equal(cursorHooksAfter.hooks.sessionStart.length, 1);
    assert.equal(cursorHooksAfter.hooks.sessionStart[0].command, "echo existing");

    removeMarkedBlock(path.join(tmpProj, "AGENTS.md"), false, []);
    assert.equal(fs.readFileSync(path.join(tmpProj, "AGENTS.md"), "utf8").trim(), "# Existing Project Rules");
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(tmpProj, { recursive: true, force: true });
  }
});
