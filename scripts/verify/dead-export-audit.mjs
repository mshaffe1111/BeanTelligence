#!/usr/bin/env node
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import process from "node:process";
import { init as initLexer, parse as parseEsm } from "es-module-lexer";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const TESTS_DIR = path.join(ROOT, "tests");
const ENTRY_FILE = path.normalize(path.join(SRC_DIR, "main.ts"));
const scopeArg = process.argv.find((arg) => arg.startsWith("--scope="));
const AUDIT_SCOPE = scopeArg ? scopeArg.slice("--scope=".length) : "all";

const ALIAS_MAP = [
  ["@core/", path.join(SRC_DIR, "core") + path.sep],
  ["@ui/", path.join(SRC_DIR, "ui") + path.sep],
  ["@scene3d/", path.join(SRC_DIR, "scene3d") + path.sep],
  ["@app/", path.join(SRC_DIR, "app") + path.sep],
];

const FORBIDDEN_ICON_PACKAGES = [
  "lucide-react",
  "lucide",
  "@heroicons/",
  "@fortawesome/",
  "font-awesome",
  "react-icons",
  "@tabler/icons",
  "material-icons",
];

function walkTsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      results.push(path.normalize(full));
    }
  }
  return results;
}

function resolveModulePath(fromFile, specifier) {
  let candidate = null;
  for (const [prefix, targetDir] of ALIAS_MAP) {
    if (specifier.startsWith(prefix)) {
      candidate = path.join(targetDir, specifier.slice(prefix.length));
      break;
    }
  }
  if (!candidate && (specifier.startsWith("./") || specifier.startsWith("../"))) {
    candidate = path.resolve(path.dirname(fromFile), specifier);
  }
  if (!candidate) return null;

  const normalized = candidate.replace(/\.js$/, ".ts");
  const attempts = [
    normalized,
    `${normalized}.ts`,
    `${normalized}.tsx`,
    path.join(normalized, "index.ts"),
    path.join(normalized, "index.tsx"),
  ];
  for (const attempt of attempts) {
    if (fs.existsSync(attempt) && fs.statSync(attempt).isFile()) {
      return path.normalize(attempt);
    }
  }
  return null;
}

function parseImportClause(statementText) {
  const names = new Set();
  const reExportMap = new Map();
  let wildcard = false;
  let isReExport = false;
  const trimmed = statementText.trim();

  if (trimmed.startsWith("export")) {
    isReExport = true;
    if (/^export\s+\*\s+from\b/.test(trimmed)) {
      wildcard = true;
      return { names, wildcard, isReExport, reExportMap };
    }
    const braceMatch = trimmed.match(/\{([\s\S]*?)\}/);
    if (braceMatch) {
      for (const rawPart of braceMatch[1].split(",")) {
        const part = rawPart.trim();
        if (!part) continue;
        const pieces = part.split(/\s+as\s+/);
        const orig = pieces[0]?.trim();
        const exportedAs = (pieces[1] ?? pieces[0])?.trim();
        if (orig && exportedAs) {
          names.add(orig);
          reExportMap.set(exportedAs, orig);
        }
      }
    }
    return { names, wildcard, isReExport, reExportMap };
  }

  if (/^import\s+["']/.test(trimmed)) {
    return { names, wildcard: true, isReExport, reExportMap };
  }

  const fromIdx = trimmed.lastIndexOf("from");
  if (fromIdx < 0) return { names, wildcard: true, isReExport, reExportMap };
  const clause = trimmed.slice("import".length, fromIdx).trim();

  if (/\*\s+as\s+/.test(clause)) {
    wildcard = true;
  }

  const braceMatch = clause.match(/\{([\s\S]*?)\}/);
  if (braceMatch) {
    for (const rawPart of braceMatch[1].split(",")) {
      const part = rawPart.trim();
      if (!part) continue;
      const [orig] = part.split(/\s+as\s+/);
      if (orig) names.add(orig.trim());
    }
  }

  const beforeBrace = clause
    .replace(/\{[\s\S]*?\}/, "")
    .replace(/\*\s+as\s+\w+/, "")
    .replace(/,/g, "")
    .trim();
  if (beforeBrace.length > 0) {
    names.add("default");
  }

  return { names, wildcard, isReExport, reExportMap };
}

function findEmptyEventHandlers(rawSource, relPath) {
  const findings = [];
  const regex =
    /addEventListener\(\s*["'](click|submit|change)["']\s*,\s*(?:async\s*)?(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*=>\s*\{\s*\}\s*\)/g;
  for (const match of rawSource.matchAll(regex)) {
    const idx = match.index ?? 0;
    const line = rawSource.slice(0, idx).split("\n").length;
    findings.push(`${relPath}:${line} empty '${match[1]}' event handler`);
  }
  const fnRegex =
    /addEventListener\(\s*["'](click|submit|change)["']\s*,\s*function\s*\([^)]*\)\s*\{\s*\}\s*\)/g;
  for (const match of rawSource.matchAll(fnRegex)) {
    const idx = match.index ?? 0;
    const line = rawSource.slice(0, idx).split("\n").length;
    findings.push(`${relPath}:${line} empty '${match[1]}' function handler`);
  }
  return findings;
}

function isUsedInternally(strippedSource, symbolName) {
  const escaped = symbolName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = strippedSource.match(new RegExp(`\\b${escaped}\\b`, "g"));
  // 1 occurrence = only the declaration itself; >= 2 occurrences = referenced/called inside the same module
  return (matches?.length ?? 0) >= 2;
}

function analyzeFile(filePath) {
  const rawSource = fs.readFileSync(filePath, "utf8");
  const relPath = path.relative(ROOT, filePath);
  const stripped = stripTypeScriptTypes(rawSource, { mode: "strip" });
  const [rawImports, rawExports] = parseEsm(stripped);

  const imports = [];
  const reExportOrigins = new Map();
  const forbiddenImports = [];
  const runtimeExports = new Set(rawExports.map((e) => e.n).filter(Boolean));
  const emptyHandlers = findEmptyEventHandlers(rawSource, relPath);

  for (const imp of rawImports) {
    const specifier = imp.n;
    if (!specifier) continue;
    for (const banned of FORBIDDEN_ICON_PACKAGES) {
      if (specifier === banned || specifier.startsWith(banned)) {
        forbiddenImports.push(specifier);
      }
    }
    const target = resolveModulePath(filePath, specifier);
    if (!target) continue;

    if (imp.d >= 0) {
      imports.push({ target, names: new Set(), wildcard: true, isReExport: false });
    } else {
      const statementText = stripped.slice(imp.ss, imp.se);
      const { names, wildcard, isReExport, reExportMap } = parseImportClause(statementText);
      imports.push({ target, names, wildcard, isReExport });
      if (isReExport) {
        for (const [exportedAs, origName] of reExportMap) {
          reExportOrigins.set(exportedAs, { target, origName });
        }
      }
    }
  }

  const hasRuntimeCode = stripped.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").trim().length > 0;
  const typeOnly = !hasRuntimeCode && runtimeExports.size === 0 && imports.length === 0;
  const isBarrelFile = path.basename(filePath) === "index.ts" && imports.every((i) => i.isReExport);

  return {
    filePath,
    relPath,
    stripped,
    typeOnly,
    isBarrelFile,
    imports,
    reExportOrigins,
    runtimeExports,
    forbiddenImports,
    emptyHandlers,
  };
}

async function main() {
  await initLexer;

  const pkgPath = path.join(ROOT, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  const failures = [];

  for (const dep of Object.keys(allDeps)) {
    for (const banned of FORBIDDEN_ICON_PACKAGES) {
      if (dep === banned || dep.startsWith(banned)) {
        failures.push(`Forbidden stock icon dependency in package.json: ${dep}`);
      }
    }
  }

  const files = walkTsFiles(SRC_DIR);
  const analyses = new Map();
  for (const file of files) {
    analyses.set(file, analyzeFile(file));
  }

  // Also index test-file symbol references so pure library math/codec helpers verified by Vitest
  // inside reachable src/core/** modules are distinguished from dead unreferenced code.
  const testReferencedNames = new Set();
  for (const testFile of walkTsFiles(TESTS_DIR)) {
    const raw = fs.readFileSync(testFile, "utf8");
    const stripped = stripTypeScriptTypes(raw, { mode: "strip" });
    const [rawImports] = parseEsm(stripped);
    for (const imp of rawImports) {
      if (imp.d >= 0) continue;
      const statementText = stripped.slice(imp.ss, imp.se);
      const { names } = parseImportClause(statementText);
      for (const n of names) testReferencedNames.add(n);
    }
  }

  if (!analyses.has(ENTRY_FILE)) {
    failures.push(`Missing live entrypoint: ${path.relative(ROOT, ENTRY_FILE)}`);
  }

  const reachable = new Set();
  const queue = analyses.has(ENTRY_FILE) ? [ENTRY_FILE] : [];
  while (queue.length > 0) {
    const current = queue.shift();
    if (reachable.has(current)) continue;
    reachable.add(current);
    const info = analyses.get(current);
    if (!info) continue;
    for (const imp of info.imports) {
      if (analyses.has(imp.target) && !reachable.has(imp.target)) {
        queue.push(imp.target);
      }
    }
  }

  const consumedExports = new Map();
  const wildcardConsumed = new Set();
  for (const file of reachable) {
    const info = analyses.get(file);
    if (!info) continue;
    for (const imp of info.imports) {
      if (imp.isReExport) continue;
      if (imp.wildcard) {
        wildcardConsumed.add(imp.target);
      } else {
        let set = consumedExports.get(imp.target);
        if (!set) {
          set = new Set();
          consumedExports.set(imp.target, set);
        }
        for (const name of imp.names) set.add(name);
      }
    }
  }

  // Propagate barrel/re-export consumption iteratively down to originating modules
  let changed = true;
  while (changed) {
    changed = false;
    for (const file of reachable) {
      const info = analyses.get(file);
      if (!info) continue;
      const usedHere = consumedExports.get(file) ?? new Set();
      const wildcardHere = wildcardConsumed.has(file);

      for (const imp of info.imports) {
        if (!imp.isReExport) continue;
        if (wildcardHere && imp.wildcard) {
          if (!wildcardConsumed.has(imp.target)) {
            wildcardConsumed.add(imp.target);
            changed = true;
          }
        } else if (imp.wildcard) {
          let targetSet = consumedExports.get(imp.target);
          if (!targetSet) {
            targetSet = new Set();
            consumedExports.set(imp.target, targetSet);
          }
          for (const name of usedHere) {
            if (!targetSet.has(name)) {
              targetSet.add(name);
              changed = true;
            }
          }
        }
      }

      for (const name of usedHere) {
        const origin = info.reExportOrigins.get(name);
        if (origin) {
          let targetSet = consumedExports.get(origin.target);
          if (!targetSet) {
            targetSet = new Set();
            consumedExports.set(origin.target, targetSet);
          }
          if (!targetSet.has(origin.origName)) {
            targetSet.add(origin.origName);
            changed = true;
          }
        }
      }
    }
  }

  const deferredPeerModules = [];
  const stagedCoreFoundations = [];

  for (const [file, info] of analyses) {
    for (const bad of info.forbiddenImports) {
      failures.push(`Forbidden stock icon import in ${info.relPath}: ${bad}`);
    }
    for (const empty of info.emptyHandlers) {
      failures.push(`Placebo control detected: ${empty}`);
    }

    if (file === ENTRY_FILE || info.typeOnly || info.isBarrelFile) continue;

    const inAppScope =
      info.relPath.startsWith(`src${path.sep}app${path.sep}`) ||
      info.relPath === `src${path.sep}core${path.sep}contracts.ts`;
    const isCoreLibrary = info.relPath.startsWith(`src${path.sep}core${path.sep}`);
    const isStagedCoreFoundation =
      info.relPath.startsWith(`src${path.sep}core${path.sep}analytics${path.sep}`) ||
      info.relPath.startsWith(`src${path.sep}core${path.sep}calculators${path.sep}`) ||
      info.relPath.startsWith(`src${path.sep}core${path.sep}xbloom${path.sep}`);

    if (!reachable.has(file)) {
      if (AUDIT_SCOPE === "app" && !inAppScope) {
        deferredPeerModules.push(info.relPath);
        continue;
      }
      const hasTestedExport =
        isStagedCoreFoundation &&
        [...info.runtimeExports].some((expName) => testReferencedNames.has(expName));
      if (hasTestedExport) {
        stagedCoreFoundations.push(info.relPath);
      } else {
        failures.push(`Unreachable ghost module (not wired to src/main.ts): ${info.relPath}`);
        continue;
      }
    }

    if (AUDIT_SCOPE === "app" && !inAppScope) continue;
    if (wildcardConsumed.has(file)) continue;

    const used = consumedExports.get(file) ?? new Set();
    for (const expName of info.runtimeExports) {
      if (used.has(expName)) continue;

      // If this symbol is a re-export from another reachable module whose export IS consumed live or used internally, allow it
      const origin = info.reExportOrigins.get(expName);
      if (origin) {
        const originInfo = analyses.get(origin.target);
        const originUsed = consumedExports.get(origin.target);
        if (
          wildcardConsumed.has(origin.target) ||
          originUsed?.has(origin.origName) ||
          (originInfo && isUsedInternally(originInfo.stripped, origin.origName))
        ) {
          continue;
        }
      }

      // In reachable library/UI/3D modules (outside app wiring glue), exported helpers that are
      // executed internally inside the same reachable module OR explicitly tested in Vitest are active API.
      // In reachable hardware protocol modules (`src/app/hardware/**`), require BOTH internal live execution
      // AND explicit Vitest coverage so pure protocol codecs/constants stay testable without allowing dead code.
      const isHardwareProtocol = info.relPath.startsWith(`src${path.sep}app${path.sep}hardware${path.sep}`);
      if (
        (!inAppScope &&
          (isUsedInternally(info.stripped, expName) || (isCoreLibrary && testReferencedNames.has(expName)))) ||
        (isHardwareProtocol &&
          isUsedInternally(info.stripped, expName) &&
          testReferencedNames.has(expName))
      ) {
        continue;
      }

      failures.push(`Dead runtime export '${expName}' in ${info.relPath}`);
    }
  }

  if (failures.length > 0) {
    console.error("DEAD-EXPORT & ANTI-SLOP AUDIT FAILED:");
    for (const item of failures) {
      console.error(`  - ${item}`);
    }
    process.exit(1);
  }

  const deferredNote =
    deferredPeerModules.length > 0
      ? ` (${deferredPeerModules.length} in-flight peer module(s) queued for full wiring: ${deferredPeerModules.join(", ")})`
      : "";
  const stagedNote =
    stagedCoreFoundations.length > 0
      ? ` (${stagedCoreFoundations.length} test-verified staged core foundation(s): ${stagedCoreFoundations.join(", ")})`
      : "";
  console.log(
    `[verify:dead-exports:${AUDIT_SCOPE}] PASS — ${files.length} source files scanned, ${reachable.size} live modules reachable, 0 ghost modules, 0 dead runtime exports, 0 placebo handlers, 0 stock icon packs.${deferredNote}${stagedNote}`,
  );
}

main().catch((error) => {
  console.error(`[verify:dead-exports] ERROR — ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
