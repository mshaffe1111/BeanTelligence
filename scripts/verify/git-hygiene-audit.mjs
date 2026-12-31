#!/usr/bin/env node
/**
 * BeanTelligence — Commercial Git & Privacy Hygiene Gate (`npm run verify:git`)
 *
 * Ensures zero personal paths, private save fixtures, internal agent configs, or
 * internal conversation UUIDs ever leak into the public repository:
 *  1. Zero tracked paths under `.local-fixtures`, `.agents`, or `AGENTS.md`.
 *  2. Zero tracked text files containing `C:\Users\`, `C:/Users/`, `/Users/mshaf`,
 *     or any internal agent conversation UUID prefix.
 *  3. Zero tracked files outside `.gitignore` referencing `.agents/`.
 *  4. Zero production/user-facing files (`src/**`, `public/**`, `index.html`,
 *     `README.md`, `package.json`, `vite.config.ts`, `.github/**`) referencing `.local-fixtures`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const FORBIDDEN_TRACKED_PATHS = [".local-fixtures", ".agents", "AGENTS.md", "scripts/assets"];
const BINARY_EXT_REGEX = /\.(?:png|jpe?g|webp|gif|ico|glb|gltf|mp3|wav|ogg|woff2?|ttf|otf|zip)$/i;

const ALWAYS_BANNED_CONTENT_RULES = [
  {
    id: "local-user-path",
    label: "Private local OS user path",
    regex: /C:\\{1,2}Users\\{1,2}|C:\/Users\/|\/Users\/mshaf\b/gi,
  },
  {
    id: "internal-agent-uuid",
    label: "Internal agent conversation UUID",
    regex: /\b(?:5e6238e0|8ec0c9ce|e4131b4a|724db0a6|6ec9406f|af58cf50)\b/gi,
  },
];

const AGENT_DIR_REF_REGEX = /\.agents\//gi;
const LOCAL_FIXTURES_REF_REGEX = /\.local-fixtures\b/gi;

function isProductionSurface(relPath) {
  return (
    relPath.startsWith("src/") ||
    relPath.startsWith("public/") ||
    relPath.startsWith(".github/") ||
    relPath === "index.html" ||
    relPath === "README.md" ||
    relPath === "package.json" ||
    relPath === "vite.config.ts"
  );
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function main() {
  const gitDir = path.join(ROOT, ".git");
  if (!fs.existsSync(gitDir)) {
    throw new Error("Git repository is not initialized (.git missing).");
  }

  const forbiddenCheck = spawnSync("git", ["ls-files", "--", ...FORBIDDEN_TRACKED_PATHS], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (forbiddenCheck.status !== 0) {
    throw new Error(`git ls-files failed: ${forbiddenCheck.stderr}`);
  }
  if (forbiddenCheck.stdout.trim()) {
    throw new Error(
      `Forbidden private/agent paths are tracked by git:\n${forbiddenCheck.stdout.trim()}`,
    );
  }

  const listRes = spawnSync("git", ["ls-files", "-z"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (listRes.status !== 0) {
    throw new Error(`git ls-files -z failed: ${listRes.stderr}`);
  }

  const trackedFiles = listRes.stdout.split("\0").filter(Boolean);
  const violations = [];
  let scannedTextFiles = 0;

  for (const relRaw of trackedFiles) {
    const relPath = relRaw.replace(/\\/g, "/");
    if (relPath === "scripts/verify/git-hygiene-audit.mjs") continue;
    if (BINARY_EXT_REGEX.test(relPath)) continue;

    const absPath = path.join(ROOT, relRaw);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;

    const text = fs.readFileSync(absPath, "utf8");
    scannedTextFiles += 1;

    for (const rule of ALWAYS_BANNED_CONTENT_RULES) {
      rule.regex.lastIndex = 0;
      let match = rule.regex.exec(text);
      while (match !== null) {
        violations.push(
          `${relPath}:${lineNumberAt(text, match.index)} [${rule.id}] ${rule.label} -> "${match[0]}"`,
        );
        match = rule.regex.exec(text);
      }
    }

    if (relPath !== ".gitignore") {
      AGENT_DIR_REF_REGEX.lastIndex = 0;
      let m = AGENT_DIR_REF_REGEX.exec(text);
      while (m !== null) {
        violations.push(
          `${relPath}:${lineNumberAt(text, m.index)} [internal-agents-dir] Tracked reference to ".agents/"`,
        );
        m = AGENT_DIR_REF_REGEX.exec(text);
      }
    }

    if (isProductionSurface(relPath)) {
      LOCAL_FIXTURES_REF_REGEX.lastIndex = 0;
      let m = LOCAL_FIXTURES_REF_REGEX.exec(text);
      while (m !== null) {
        violations.push(
          `${relPath}:${lineNumberAt(text, m.index)} [private-fixture-ref] Production surface references ".local-fixtures"`,
        );
        m = LOCAL_FIXTURES_REF_REGEX.exec(text);
      }
    }
  }

  if (violations.length > 0) {
    console.error(`[verify:git] FAILED — ${violations.length} hygiene violation(s) detected:`);
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(
    `[verify:git] PASS — ${scannedTextFiles} tracked text files scanned, 0 private fixtures/paths, 0 .agents/ leaks, 0 internal conversation UUIDs.`,
  );
}

main();
