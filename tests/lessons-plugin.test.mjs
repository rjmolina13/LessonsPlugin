import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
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
  auditSecrets,
  collectGuides,
  ensureLessonsGitignore,
  initLessonsDir,
  isCredentialFile,
  parseFrontmatter,
  rebuildIndex,
  searchGuides,
  secureCredentialPermissions,
} from "../skills/guides/scripts/rebuild_index.mjs";
import {
  buildStartupContext,
  detectFormat,
  formatHookOutput,
} from "../skills/guides/scripts/session_start_index.mjs";
import {
  SUPPORTED_AGENTS,
  SUPPORTED_VARIANTS,
  applyAgentTarget,
  detectInstalledAgents,
  loadVariantAssets,
  parseAgentSelection,
  removeMarkedBlock,
  upsertMarkedBlock,
} from "../scripts/install.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTempDir(prefix = "lessons-plugin-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("all plugin manifests, hook configs, and variant overlays conform to schema", () => {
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
  assert.equal(agyManifest.displayName, "LessonsPlugin (Redacted)");
  assert.equal(agyManifest.suggestedPrompts.length, 3);
  assert.ok(fs.existsSync(path.join(REPO_ROOT, agyManifest.logo)), "Logo asset must exist");

  // Root files match Redacted variant by default
  const redacted = loadVariantAssets("redacted", REPO_ROOT);
  const personal = loadVariantAssets("personal", REPO_ROOT);
  assert.equal(
    fs.readFileSync(path.join(REPO_ROOT, "rules", "AGENTS.md"), "utf8"),
    redacted.ruleContent
  );
  assert.equal(
    fs.readFileSync(path.join(REPO_ROOT, "skills", "guides", "SKILL.md"), "utf8"),
    redacted.skillContent
  );
  assert.ok(personal.ruleContent.includes("CREDENTIALS.local.md"));
  assert.ok(personal.skillContent.includes("CREDENTIALS.local.md"));
  assert.ok(personal.credentialsTemplatePath && fs.existsSync(personal.credentialsTemplatePath));

  const rulePath = path.join(REPO_ROOT, "rules", "AGENTS.md");
  assert.ok(fs.statSync(rulePath).size < 24000, "rules/AGENTS.md must stay well below 24 KB limit");
  assert.ok(!fs.existsSync(path.join(REPO_ROOT, "rules", "GEMINI.md")), "Do not duplicate rules/GEMINI.md");
});

test("paths.mjs resolves Linux XDG, macOS, Windows standard & OneDrive, and VS Code user dirs", () => {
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

  assert.equal(
    resolveLessonsDir({ platform: "darwin", homeDir: "/Users/dev", env: {} }),
    "/Users/dev/Documents/Lessons"
  );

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

test("rebuild_index.mjs excludes credential sidecars, maintains .gitignore/0600, and audits secrets", () => {
  assert.equal(isCredentialFile("CREDENTIALS.local.md"), true);
  assert.equal(isCredentialFile("_credentials.md"), true);
  assert.equal(isCredentialFile("auth.local.md"), true);
  assert.equal(isCredentialFile("credentials.md"), true);
  assert.equal(isCredentialFile("oauth-flow-guide.md"), false);

  const tmp = makeTempDir("lessons-kb-");
  try {
    const initRes = initLessonsDir(tmp, { variant: "personal" });
    assert.equal(initRes.topicCount, 0);
    assert.equal(initRes.guideCount, 0);
    assert.ok(fs.existsSync(path.join(tmp, "_templates", "guide-template.md")));
    assert.ok(fs.existsSync(path.join(tmp, "_templates", "credentials-template.md")));
    assert.ok(fs.existsSync(path.join(tmp, ".gitignore")));
    assert.ok(fs.readFileSync(path.join(tmp, ".gitignore"), "utf8").includes("*.local.md"));

    // Hidden directories and _templates must be ignored
    fs.mkdirSync(path.join(tmp, ".git"), { recursive: true });
    fs.writeFileSync(path.join(tmp, ".git", "ignored.md"), "# Ignored\n", "utf8");

    // Add two topic dirs + a CREDENTIALS.local.md sidecar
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
        "Set `API_KEY=<API_KEY>` when testing.",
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
    const credPath = path.join(tmp, "docker-networking", "CREDENTIALS.local.md");
    fs.writeFileSync(
      credPath,
      "# Secret Creds\n- API_KEY: ghp_1234567890abcdefghijklmnopqrstuvwxyz1234\n",
      "utf8"
    );

    fs.mkdirSync(path.join(tmp, "linux-storage"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "linux-storage", "exfat-tips.md"),
      "# ExFAT Mount Tips\n\nAlways specify uid and gid in fstab for exfat volumes.\n",
      "utf8"
    );

    // Rebuild and verify CREDENTIALS.local.md is 100% absent from INDEX.md and searchGuides
    const built = rebuildIndex(tmp);
    assert.equal(built.topicCount, 2);
    assert.equal(built.guideCount, 3);
    const indexText = fs.readFileSync(path.join(tmp, "INDEX.md"), "utf8");
    assert.ok(!indexText.includes("CREDENTIALS.local.md"), "INDEX.md must stay 100% blind to credentials");
    assert.ok(!indexText.includes("ghp_"), "INDEX.md must never contain secrets");
    assert.equal(searchGuides(tmp, "CREDENTIALS").length, 0);

    const readmePos = indexText.indexOf("docker-networking/README.md");
    const dnsPos = indexText.indexOf("docker-networking/z-dns.md");
    assert.ok(readmePos > 0 && dnsPos > readmePos, "README.md must appear first inside topic");
    assert.ok(indexText.includes("ExFAT Mount Tips"), "Missing-frontmatter guide uses heading fallback");

    // Secure 0600 permissions on POSIX and verify secret audit in personal vs redacted mode
    secureCredentialPermissions(tmp);
    if (process.platform !== "win32") {
      assert.equal(fs.statSync(credPath).mode & 0o777, 0o600);
    }

    const personalAuditClean = auditSecrets(tmp, { mode: "personal" });
    assert.equal(personalAuditClean.findings.length, 0);

    const redactedAuditStray = auditSecrets(tmp, { mode: "redacted" });
    assert.equal(redactedAuditStray.findings.length, 1);
    assert.equal(redactedAuditStray.findings[0].kind, "stray-credential-file");

    // Verify leaked token in a REGULAR guide is caught in BOTH modes
    fs.writeFileSync(
      path.join(tmp, "linux-storage", "leaked.md"),
      "# Leaked\nTOKEN=ghp_9876543210zyxwvutsrqponmlkjihgfedcba9876\n",
      "utf8"
    );
    const leakInPersonal = auditSecrets(tmp, { mode: "personal" });
    assert.ok(leakInPersonal.findings.some((f) => f.kind === "github-token" && f.file === "linux-storage/leaked.md"));

    // Idempotent .gitignore preservation
    fs.writeFileSync(path.join(tmp, ".gitignore"), "# user custom rule\n*.bak\n", "utf8");
    ensureLessonsGitignore(tmp);
    const gi = fs.readFileSync(path.join(tmp, ".gitignore"), "utf8");
    assert.ok(gi.includes("*.bak") && gi.includes("*.local.md"));

    const topicsMap = collectGuides(tmp);
    assert.deepEqual([...topicsMap.keys()], ["docker-networking", "linux-storage"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("session_start_index.mjs adapts formats, excludes credentials, enforces cap, and fails open", () => {
  assert.equal(detectFormat("auto", { conversationId: "abc" }), "antigravity");
  assert.equal(detectFormat("auto", { session_id: "abc", hook_event_name: "SessionStart" }), "claude");
  assert.equal(detectFormat("auto", { cursor_version: "1.0" }), "cursor");
  assert.equal(detectFormat("gemini", { conversationId: "abc" }), "gemini");

  const tmp = makeTempDir("lessons-hook-");
  try {
    initLessonsDir(tmp, { variant: "personal" });
    assert.equal(buildStartupContext(tmp, 5000), "");
    assert.equal(formatHookOutput("antigravity", ""), "{}");
    assert.equal(formatHookOutput("claude", ""), "{}");

    fs.mkdirSync(path.join(tmp, "git-workflows"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "git-workflows", "worktrees.md"),
      "---\ntitle: Git Worktrees\ntopic: git-workflows\ntype: how-to\ntags: [git]\nupdated: 2026-11-27\nsummary: Parallel branches cleanly.\n---\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "git-workflows", "CREDENTIALS.local.md"),
      "# Secret\nSUPER_SECRET_TOKEN_SHOULD_NEVER_INJECT\n",
      "utf8"
    );
    rebuildIndex(tmp);

    const ctx = buildStartupContext(tmp, 5000);
    assert.ok(ctx.includes("Git Worktrees"));
    assert.ok(!ctx.includes("SUPER_SECRET_TOKEN_SHOULD_NEVER_INJECT"));
    assert.ok(!ctx.includes("CREDENTIALS.local.md"));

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

    // Regression check for long OS temp paths (e.g., macOS /var/folders/... or Windows AppData)
    const deepRoot = path.join(
      tmp,
      "very-long-os-temp-prefix-simulating-macos-var-folders-and-windows-appdata",
      "nested-lessons-root"
    );
    fs.mkdirSync(deepRoot, { recursive: true });
    for (let i = 0; i < 30; i += 1) {
      const slug = `deep-topic-${String(i).padStart(2, "0")}`;
      fs.mkdirSync(path.join(deepRoot, slug), { recursive: true });
      fs.writeFileSync(
        path.join(deepRoot, slug, "guide.md"),
        `---\ntitle: Deep Guide ${i}\ntopic: ${slug}\ntype: reference\ntags: [deep]\nupdated: 2026-12-30\nsummary: ${"Long summary text ".repeat(5)}\n---\n`,
        "utf8"
      );
    }
    rebuildIndex(deepRoot);
    const deepCompacted = buildStartupContext(deepRoot, 1200);
    assert.ok(deepCompacted.length <= 1200, `Expected <= 1200 chars on deep path, got ${deepCompacted.length}`);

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

test("install.mjs supports Redacted & Personal variants, switches cleanly, gates non-TTY Personal, and uninstalls", () => {
  assert.deepEqual(SUPPORTED_VARIANTS, ["redacted", "personal"]);
  assert.deepEqual(parseAgentSelection("1, 4, cursor", ["antigravity"]), ["antigravity", "cursor"]);
  assert.deepEqual(parseAgentSelection("auto", ["claude", "codex"]), ["claude", "codex"]);
  assert.equal(parseAgentSelection("all", []).length, SUPPORTED_AGENTS.length);
  assert.throws(() => parseAgentSelection("nonexistent-ide", []));

  const tmpHome = makeTempDir("lessons-home-");
  const tmpProj = makeTempDir("lessons-proj-");
  const tmpKb = path.join(tmpHome, "Documents", "Lessons");
  try {
    fs.mkdirSync(path.join(tmpHome, ".cursor"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, ".cursor", "hooks.json"),
      JSON.stringify({ version: 1, hooks: { sessionStart: [{ command: "echo existing" }] } }, null, 2),
      "utf8"
    );
    fs.writeFileSync(path.join(tmpProj, "AGENTS.md"), "# Existing Project Rules\n", "utf8");

    // 1. Install Personal across all 20 agents
    for (const agent of SUPPORTED_AGENTS) {
      applyAgentTarget(agent, { variant: "personal", scope: "global", homeDir: tmpHome, projectDir: tmpProj });
      applyAgentTarget(agent, { variant: "personal", scope: "project", homeDir: tmpHome, projectDir: tmpProj });
    }

    const agyDir = path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin");
    const agyPersonalManifest = JSON.parse(fs.readFileSync(path.join(agyDir, "plugin.json"), "utf8"));
    assert.equal(agyPersonalManifest.displayName, "LessonsPlugin (Personal)");
    assert.ok(!fs.existsSync(path.join(agyDir, "variants")), "variants/ overlay folder must not be copied");
    assert.ok(!fs.existsSync(path.join(agyDir, "docs")), "docs/ must not be copied");
    assert.ok(fs.existsSync(path.join(agyDir, "skills", "guides", "resources", "credentials-template.md")));
    assert.ok(fs.readFileSync(path.join(agyDir, "rules", "AGENTS.md"), "utf8").includes("CREDENTIALS.local.md"));
    assert.ok(
      fs.readFileSync(path.join(tmpProj, ".cursor", "rules", "lessons-guides.mdc"), "utf8").includes("CREDENTIALS.local.md")
    );

    // 2. Switch Antigravity & Cursor in-place from Personal -> Redacted and verify cleanup
    applyAgentTarget("antigravity", { variant: "redacted", scope: "global", homeDir: tmpHome, projectDir: tmpProj });
    const agyRedactedManifest = JSON.parse(fs.readFileSync(path.join(agyDir, "plugin.json"), "utf8"));
    assert.equal(agyRedactedManifest.displayName, "LessonsPlugin (Redacted)");
    assert.ok(!fs.existsSync(path.join(agyDir, "skills", "guides", "resources", "credentials-template.md")));
    assert.ok(fs.readFileSync(path.join(agyDir, "rules", "AGENTS.md"), "utf8").includes("Strict Zero-Secrets Policy"));

    // 3. CLI non-TTY safety gate: --variant personal without --yes must fail with exit 1
    const installerScript = path.join(REPO_ROOT, "scripts", "install.mjs");
    const blocked = spawnSync(
      process.execPath,
      [installerScript, "--variant", "personal", "--agent", "antigravity", "--home", tmpHome, "--lessons-dir", tmpKb],
      { encoding: "utf8" }
    );
    assert.equal(blocked.status, 1);
    assert.ok(blocked.stderr.includes("--yes"));

    // With --yes, non-TTY Personal succeeds and bootstraps credentials-template.md + .gitignore
    const allowed = spawnSync(
      process.execPath,
      [
        installerScript,
        "--variant",
        "personal",
        "--agent",
        "antigravity",
        "--home",
        tmpHome,
        "--lessons-dir",
        tmpKb,
        "--yes",
      ],
      { encoding: "utf8" }
    );
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.ok(fs.existsSync(path.join(tmpKb, "_templates", "credentials-template.md")));
    assert.ok(fs.existsSync(path.join(tmpKb, ".gitignore")));

    // CLI --list-variants works cleanly
    const listVar = execFileSync(process.execPath, [installerScript, "--list-variants"], { encoding: "utf8" });
    assert.ok(listVar.includes("redacted") && listVar.includes("personal"));

    // Existing Cursor hook must be preserved alongside LessonsPlugin hook
    const cursorHooks = JSON.parse(fs.readFileSync(path.join(tmpHome, ".cursor", "hooks.json"), "utf8"));
    assert.equal(cursorHooks.hooks.sessionStart.length, 2);

    const detected = detectInstalledAgents({ homeDir: tmpHome });
    assert.ok(detected.includes("antigravity") && detected.includes("cursor") && detected.includes("claude"));

    // Idempotent marked block upsert preserves existing content
    upsertMarkedBlock(path.join(tmpProj, "AGENTS.md"), "Updated body", false, []);
    const projAgentsAfter = fs.readFileSync(path.join(tmpProj, "AGENTS.md"), "utf8");
    assert.equal(projAgentsAfter.split("<!-- lessons-plugin:start -->").length - 1, 1);

    // Uninstall all 20 agents and confirm clean rollback
    for (const agent of SUPPORTED_AGENTS) {
      applyAgentTarget(agent, { scope: "global", homeDir: tmpHome, projectDir: tmpProj, uninstall: true });
      applyAgentTarget(agent, { scope: "project", homeDir: tmpHome, projectDir: tmpProj, uninstall: true });
    }
    assert.ok(!fs.existsSync(agyDir));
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

test("online installers (online-install.sh & online-install.ps1) enforce safety, download, install, and clean temp dirs", async () => {
  const shPath = path.join(REPO_ROOT, "scripts", "online-install.sh");
  const ps1Path = path.join(REPO_ROOT, "scripts", "online-install.ps1");
  assert.ok(fs.existsSync(shPath), "Missing scripts/online-install.sh");
  assert.ok(fs.existsSync(ps1Path), "Missing scripts/online-install.ps1");

  const shText = fs.readFileSync(shPath, "utf8");
  const ps1Text = fs.readFileSync(ps1Path, "utf8");

  // Safety & portability invariants
  assert.ok(shText.includes("trap cleanup EXIT INT TERM"), "online-install.sh must trap cleanup on EXIT/INT/TERM");
  assert.ok(shText.includes("< /dev/tty"), "online-install.sh must reconnect /dev/tty for curl | bash interactivity");
  assert.ok(ps1Text.includes("finally"), "online-install.ps1 must clean up temp dir in finally block");
  assert.ok(ps1Text.includes("Remove-Item"), "online-install.ps1 must remove temp directory");
  assert.ok(!/^\s*exit\b/m.test(ps1Text), "online-install.ps1 must not call bare exit (would close PowerShell under irm | iex)");

  if (process.platform !== "win32") {
    const syntaxCheck = spawnSync("bash", ["-n", shPath], { encoding: "utf8" });
    assert.equal(syntaxCheck.status, 0, syntaxCheck.stderr);

    // Reject invalid LESSONS_PLUGIN_REF before downloading
    const badRef = spawnSync("bash", [shPath], {
      env: { ...process.env, LESSONS_PLUGIN_REF: "../bad;ref" },
      encoding: "utf8",
    });
    assert.notEqual(badRef.status, 0);
  }

  // Hermetic end-to-end test: package local repo archive, serve over 127.0.0.1, run online bootstrapper, verify cleanup
  const tmpWork = makeTempDir("lessons-online-test-");
  const tmpHome = path.join(tmpWork, "home");
  const tmpKb = path.join(tmpHome, "Documents", "Lessons");
  const isolatedTmp = path.join(tmpWork, "scratch-tmp");
  fs.mkdirSync(tmpHome, { recursive: true });
  fs.mkdirSync(isolatedTmp, { recursive: true });

  let server;
  try {
    const isWin = process.platform === "win32";
    const archiveFile = path.join(tmpWork, isWin ? "repo.zip" : "repo.tar.gz");
    const stageRoot = path.join(tmpWork, "stage");
    const stageRepo = path.join(stageRoot, "LessonsPlugin-main");
    fs.mkdirSync(stageRepo, { recursive: true });

    // Copy minimal repo tree needed by scripts/install.mjs
    for (const rel of [
      "plugin.json",
      "hooks.json",
      "gemini-extension.json",
      "package.json",
      "assets",
      "rules",
      "skills",
      "scripts",
      "variants",
    ]) {
      fs.cpSync(path.join(REPO_ROOT, rel), path.join(stageRepo, rel), { recursive: true });
    }

    if (isWin) {
      execFileSync(
        "pwsh",
        [
          "-NoProfile",
          "-Command",
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${stageRoot.replace(/'/g, "''")}', '${archiveFile.replace(/'/g, "''")}')`,
        ],
        { encoding: "utf8" }
      );
    } else {
      execFileSync("tar", ["-czf", archiveFile, "-C", stageRoot, "LessonsPlugin-main"], {
        encoding: "utf8",
      });
    }

    const archiveBytes = fs.readFileSync(archiveFile);
    server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": isWin ? "application/zip" : "application/gzip" });
      res.end(archiveBytes);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const archiveUrl = `http://127.0.0.1:${port}/archive`;

    const runAsync = (cmd, args, opts) =>
      new Promise((resolve, reject) => {
        const child = spawn(cmd, args, opts);
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => {
          stdout += d.toString();
        });
        child.stderr.on("data", (d) => {
          stderr += d.toString();
        });
        child.on("error", reject);
        child.on("close", (status) => resolve({ status, stdout, stderr }));
      });

    const runner = isWin
      ? await runAsync(
          "pwsh",
          [
            "-NoProfile",
            "-File",
            ps1Path,
            "--variant",
            "redacted",
            "--agent",
            "antigravity",
            "--home",
            tmpHome,
            "--lessons-dir",
            tmpKb,
            "--yes",
          ],
          {
            env: {
              ...process.env,
              TEMP: isolatedTmp,
              TMP: isolatedTmp,
              LESSONS_PLUGIN_ARCHIVE_URL: archiveUrl,
            },
          }
        )
      : await runAsync(
          "bash",
          [
            shPath,
            "--variant",
            "redacted",
            "--agent",
            "antigravity",
            "--home",
            tmpHome,
            "--lessons-dir",
            tmpKb,
            "--yes",
          ],
          {
            env: {
              ...process.env,
              TMPDIR: isolatedTmp,
              LESSONS_PLUGIN_ARCHIVE_URL: archiveUrl,
            },
          }
        );

    assert.equal(runner.status, 0, `Online installer failed:\nSTDOUT:\n${runner.stdout}\nSTDERR:\n${runner.stderr}`);
    assert.ok(
      fs.existsSync(path.join(tmpHome, ".gemini", "config", "plugins", "lessons-plugin", "plugin.json")),
      "Plugin must be installed into target home"
    );
    assert.ok(fs.existsSync(path.join(tmpKb, "INDEX.md")), "Lessons KB must be bootstrapped");

    // Verify zero leftover temporary download folders remain
    const leftovers = fs
      .readdirSync(isolatedTmp)
      .filter((name) => name.startsWith("lessons-plugin-install-"));
    assert.deepEqual(leftovers, [], `Expected temp dir cleanup, found leftovers: ${leftovers.join(", ")}`);
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    fs.rmSync(tmpWork, { recursive: true, force: true });
  }
});
