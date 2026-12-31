#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const IS_WIN = process.platform === "win32";
const NPM_BIN = IS_WIN ? "npm.cmd" : "npm";

function runStep(label, command, args) {
  const started = Date.now();
  console.log(`\n=== [GATE] ${label} ===`);
  const res =
    IS_WIN && command.endsWith(".cmd")
      ? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", command, ...args], {
          cwd: ROOT,
          stdio: "inherit",
        })
      : spawnSync(command, args, {
          cwd: ROOT,
          stdio: "inherit",
        });
  const elapsed = Date.now() - started;
  if (res.error) {
    throw new Error(`${label} failed to launch: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`${label} exited with code ${res.status} (${elapsed}ms)`);
  }
  return { label, elapsed };
}

function checkDistAssets() {
  const started = Date.now();
  console.log("\n=== [GATE] Production dist/ Asset Integrity ===");
  const distDir = path.join(ROOT, "dist");
  const indexHtmlPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error("dist/index.html missing after vite build.");
  }
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  const assetRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  let checked = 0;

  for (const ref of assetRefs) {
    if (ref.startsWith("http://") || ref.startsWith("https://") || ref.startsWith("data:") || ref.startsWith("#")) {
      continue;
    }
    const resolved = path.join(distDir, ref.replace(/^\.?\//, ""));
    if (!fs.existsSync(resolved)) {
      throw new Error(`Broken asset reference in dist/index.html: '${ref}' -> missing ${resolved}`);
    }
    checked += 1;
  }

  const manifestPath = path.join(distDir, "manifest.webmanifest");
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const icon of manifest.icons ?? []) {
      if (icon?.src && !icon.src.startsWith("data:")) {
        const iconFile = path.join(distDir, icon.src.replace(/^\.?\//, ""));
        if (!fs.existsSync(iconFile)) {
          throw new Error(`Broken manifest icon path: '${icon.src}' -> missing ${iconFile}`);
        }
        checked += 1;
      }
    }
  }

  // Verify all 49 custom PNGs (26 brewer + 16 sensory + 5 Beanjamin + 1 roastery bag + 1 hero brand logo) + 2 GLB models + version.json
  const requiredArt = [
    "art/beantelligence_logo.png",
    "art/brewers/aeropress.png",
    "art/brewers/april.png",
    "art/brewers/cafec_deep_27.png",
    "art/brewers/ceado_hoop.png",
    "art/brewers/chemex.png",
    "art/brewers/clever.png",
    "art/brewers/cold.png",
    "art/brewers/drip.png",
    "art/brewers/espresso.png",
    "art/brewers/fellow_aiden.png",
    "art/brewers/fellow_stagg_x.png",
    "art/brewers/flair_58.png",
    "art/brewers/kalita.png",
    "art/brewers/moka.png",
    "art/brewers/nextlevel_pulsar.png",
    "art/brewers/orea_v4.png",
    "art/brewers/origami.png",
    "art/brewers/philips5500.png",
    "art/brewers/phin.png",
    "art/brewers/press.png",
    "art/brewers/siphon.png",
    "art/brewers/switch.png",
    "art/brewers/timemore_b75.png",
    "art/brewers/turkish.png",
    "art/brewers/v60.png",
    "art/brewers/xbloom.png",
    "art/roastery_bag.png",
    "art/sensory/astringent.png",
    "art/sensory/bitter.png",
    "art/sensory/burnt.png",
    "art/sensory/choked.png",
    "art/sensory/gassy.png",
    "art/sensory/great.png",
    "art/sensory/hollow.png",
    "art/sensory/muddy.png",
    "art/sensory/muted.png",
    "art/sensory/notforme.png",
    "art/sensory/papery.png",
    "art/sensory/sour.png",
    "art/sensory/stale.png",
    "art/sensory/strong.png",
    "art/sensory/thin.png",
    "art/sensory/uneven.png",
    "art/beanjamin/wave.png",
    "art/beanjamin/mug.png",
    "art/beanjamin/think.png",
    "art/beanjamin/celebrate.png",
    "art/beanjamin/avatar.png",
    "models/kettle.glb",
    "models/beanjamin_v2.glb",
  ];
  for (const rel of requiredArt) {
    const abs = path.join(distDir, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).size < 100) {
      throw new Error(`Missing or corrupt built art/model asset: '${rel}' -> ${abs}`);
    }
    checked += 1;
  }

  const versionJsonPath = path.join(distDir, "version.json");
  if (!fs.existsSync(versionJsonPath)) {
    throw new Error(`Missing build-stamped dist/version.json -> ${versionJsonPath}`);
  }
  const versionMeta = JSON.parse(fs.readFileSync(versionJsonPath, "utf8"));
  if (!versionMeta?.buildId) {
    throw new Error("Invalid dist/version.json: missing buildId.");
  }
  checked += 1;

  console.log(
    `[verify:dist] PASS — ${checked} built asset paths verified in dist/ (incl. 26 brewer + 16 sensory + 5 Beanjamin + 1 roastery bag PNGs + 2 GLB models + version.json).`,
  );
  return { label: "dist/ Asset Integrity", elapsed: Date.now() - started };
}

function main() {
  const scopeArg = process.argv.find((arg) => arg.startsWith("--scope="));
  const auditArgs = ["--disable-warning=ExperimentalWarning", "scripts/verify/dead-export-audit.mjs"];
  const slopArgs = ["scripts/verify/anti-slop-audit.mjs"];
  const flagshipArgs = ["scripts/verify/phase2-flagship-audit.mjs"];
  if (scopeArg) {
    auditArgs.push(scopeArg);
    slopArgs.push(scopeArg);
    flagshipArgs.push(scopeArg);
  }

  const results = [];
  results.push(runStep("Git Fixture, Path & Privacy Hygiene", process.execPath, ["scripts/verify/git-hygiene-audit.mjs"]));
  results.push(runStep("Oxlint", NPM_BIN, ["run", "lint"]));
  results.push(runStep("TypeScript Strict Check (tsc --noEmit)", NPM_BIN, ["run", "typecheck"]));
  results.push(runStep("Vitest Suite", NPM_BIN, ["run", "test"]));
  results.push(runStep("Anti-Slop & Zero-Pill Audit", process.execPath, slopArgs));
  results.push(runStep("Phase 2 Flagship Visual & UX Audit", process.execPath, flagshipArgs));
  results.push(runStep("Dead-Export & Unwired-Control Audit", process.execPath, auditArgs));
  results.push(runStep("Production Build (vite build)", NPM_BIN, ["run", "build"]));
  results.push(checkDistAssets());

  console.log("\n==========================================");
  console.log("ALL VERIFICATION GATES PASSED:");
  for (const item of results) {
    console.log(`  [PASS] ${item.label} (${item.elapsed}ms)`);
  }
  console.log("==========================================");
}

try {
  main();
} catch (error) {
  console.error(`\n[VERIFY FAILED] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
