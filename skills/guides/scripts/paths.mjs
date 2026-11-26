import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Strip surrounding single or double quotes from a string value.
 */
function stripQuotes(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Expand a leading ~ or $HOME in a path string.
 */
export function expandHome(inputPath, homeDir = os.homedir(), pathImpl = path) {
  if (!inputPath) return inputPath;
  if (inputPath === "~") return homeDir;
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return pathImpl.join(homeDir, inputPath.slice(2));
  }
  if (inputPath.startsWith("$HOME/")) {
    return pathImpl.join(homeDir, inputPath.slice("$HOME/".length));
  }
  if (inputPath === "$HOME") {
    return homeDir;
  }
  return inputPath;
}

/**
 * Detect whether the current process is running inside Windows Subsystem for Linux.
 */
export function isWsl(platform = process.platform, fsImpl = fs) {
  if (platform !== "linux") return false;
  try {
    const version = fsImpl.readFileSync("/proc/version", "utf8").toLowerCase();
    return version.includes("microsoft") || version.includes("wsl");
  } catch {
    return false;
  }
}

/**
 * Resolve the user's Documents directory portably across Linux (XDG), macOS, and Windows (including OneDrive).
 */
export function resolveDocumentsDir(options = {}) {
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? os.homedir();
  const env = options.env ?? process.env;
  const fsImpl = options.fsImpl ?? fs;
  const pathImpl = options.pathImpl ?? (platform === "win32" ? path.win32 : path.posix);

  if (platform === "win32") {
    const candidates = [];
    const standardDocs = pathImpl.join(homeDir, "Documents");

    // Prefer an existing Lessons folder if the user already has one in standard Documents
    if (fsImpl.existsSync(pathImpl.join(standardDocs, "Lessons"))) {
      return standardDocs;
    }

    // Check OneDrive Known Folder Move paths (Personal & Business)
    const oneDriveEnvDirs = [env.OneDrive, env.OneDriveCommercial, env.OneDriveConsumer].filter(Boolean);
    for (const odDir of oneDriveEnvDirs) {
      candidates.push(pathImpl.join(odDir, "Documents"));
    }

    try {
      const entries = fsImpl.readdirSync(homeDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && (entry.name === "OneDrive" || entry.name.startsWith("OneDrive - "))) {
          candidates.push(pathImpl.join(homeDir, entry.name, "Documents"));
        }
      }
    } catch {
      // Ignore unreadable home directory edge cases
    }

    // First check if any OneDrive Documents already holds Lessons
    for (const candidate of candidates) {
      if (fsImpl.existsSync(pathImpl.join(candidate, "Lessons"))) {
        return candidate;
      }
    }
    // Otherwise prefer an existing OneDrive Documents folder if standard Documents does not exist
    if (!fsImpl.existsSync(standardDocs)) {
      for (const candidate of candidates) {
        if (fsImpl.existsSync(candidate)) {
          return candidate;
        }
      }
    }
    return standardDocs;
  }

  if (platform === "linux") {
    const xdgConfigHome = env.XDG_CONFIG_HOME
      ? expandHome(env.XDG_CONFIG_HOME, homeDir, pathImpl)
      : pathImpl.join(homeDir, ".config");
    const userDirsFile = pathImpl.join(xdgConfigHome, "user-dirs.dirs");
    try {
      const content = fsImpl.readFileSync(userDirsFile, "utf8").replace(/\r\n/g, "\n");
      for (const line of content.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const match = trimmed.match(/^XDG_DOCUMENTS_DIR=(.+)$/);
        if (match) {
          const resolved = expandHome(stripQuotes(match[1]), homeDir, pathImpl);
          if (resolved) return resolved;
        }
      }
    } catch {
      // Fall back to ~/Documents when XDG user-dirs is absent
    }
  }

  return pathImpl.join(homeDir, "Documents");
}

/**
 * Resolve the Lessons knowledge base directory.
 * Priority: explicit rootOverride -> LESSONS_DIR env var -> <Documents>/Lessons.
 */
export function resolveLessonsDir(options = {}) {
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? os.homedir();
  const env = options.env ?? process.env;
  const pathImpl = options.pathImpl ?? (platform === "win32" ? path.win32 : path.posix);

  if (options.rootOverride) {
    return pathImpl.resolve(expandHome(options.rootOverride, homeDir, pathImpl));
  }
  if (env.LESSONS_DIR && env.LESSONS_DIR.trim()) {
    return pathImpl.resolve(expandHome(env.LESSONS_DIR.trim(), homeDir, pathImpl));
  }
  const docsDir = resolveDocumentsDir({ ...options, platform, homeDir, env, pathImpl });
  return pathImpl.join(docsDir, "Lessons");
}

/**
 * Resolve VS Code's global User directory across Windows, macOS, and Linux.
 */
export function resolveVSCodeUserDir(options = {}) {
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? os.homedir();
  const env = options.env ?? process.env;
  const pathImpl = options.pathImpl ?? (platform === "win32" ? path.win32 : path.posix);

  if (platform === "win32") {
    const appData = env.APPDATA || pathImpl.join(homeDir, "AppData", "Roaming");
    return pathImpl.join(appData, "Code", "User");
  }
  if (platform === "darwin") {
    return pathImpl.join(homeDir, "Library", "Application Support", "Code", "User");
  }
  const xdgConfig = env.XDG_CONFIG_HOME
    ? expandHome(env.XDG_CONFIG_HOME, homeDir, pathImpl)
    : pathImpl.join(homeDir, ".config");
  return pathImpl.join(xdgConfig, "Code", "User");
}
