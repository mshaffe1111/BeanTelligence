#!/usr/bin/env node
/**
 * BeanTelligence — Phase 2 Flagship Visual & UX Gate (`npm run verify:flagship`)
 *
 * Locked to the official Phase 2 OKLCH Flagship Palette:
 *   ALLOWED luminous warm-light surfaces:
 *     - Canvas / cyclorama: `#F9F7F3` (`oklch(0.978 0.007 78)`)
 *     - Elevated cards:     `#FFFFFF` (3-layer warm ambient shadow — explicitly allowed!)
 *     - Sunken well / chip: `#F1EFEA`
 *     - Airy chrome bars:   `#FCFBF9`
 *     - Accents (MAX 2):    `#C24D2C` / `#A63C1E` (Hero Terracotta) +
 *                           `#2D6345` / `#ECF4EF` (Quiet Sage) +
 *                           `#B5372E` / `#FBEEEC` (Triggered Error/Warning ONLY)
 *
 * STRICTLY BANNED (Deterministic Zero-Blind-Spot Gates):
 *  1. BT-078: Any native OS `<select>` in `src/ui/**`
 *  2. BT-078: Any naked `<input type="checkbox">` in `src/ui/**`
 *  3. BT-077: Any dingy khaki-cardboard hex (`#ede4d5`, `#dfd5c3`, `#e6dcc9`, `#e1d5c1`, `#d4c5ad`)
 *  4. BT-077: Any sterile hospital-blue-white (`#f4f8f8`), legacy dark canopy (`#2a4a3a`),
 *             or 6-hue pastel Tailwind badge hexes (`#d7e7f2`, `#f8e5db`, `#f3e8c6`, `#dfece3`,
 *             `#f4ded5`, `#dceadb`, `#f4e7cc`, `#dae5ec`, `#f4dcda`) + max 3 `--accent-*-wash` tokens
 *  5. BT-079: Anti-wireframe border budget (`1px solid` <= 12/file, <= 24 total in `src/styles/**`)
 *  6. BT-080: Any bamboo/dowel picket fence (`cafeWallFlute`, `backShelf`, `fluteGeo`, `fluteMat`,
 *             `ribCount = 19`, `bamboo`, `dowel`, `picket`, `fence`, `railing`, `wallSlat`,
 *             `oakSlat`, `woodSlat`) in `src/scene3d/**`
 *  7. BT-080: Cramped mobile 3D stage heights in `src/styles/layout.css`
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const scopeArg = process.argv.find((arg) => arg.startsWith("--scope="));
const AUDIT_SCOPE = scopeArg ? scopeArg.slice("--scope=".length) : "all";
const JSON_MODE = process.argv.includes("--json");

const MAX_BORDERS_PER_CSS_FILE = 12;
const MAX_BORDERS_TOTAL = 24;
const MAX_ACCENT_WASH_TOKENS = 3;

const KHAKI_CARDBOARD_REGEX =
  /(?:#|0x)(?:ede4d5|dfd5c3|e6dcc9|e1d5c1|d4c5ad|d9ccb9|c7baa3|d2c5ae)\b|rgba?\(\s*237\s*,\s*228\s*,\s*213\b/gi;

const BANNED_PALETTE_HEX_REGEX =
  /(?:#|0x)(?:f4f8f8|2a4a3a|d7e7f2|f8e5db|f3e8c6|dfece3|f4ded5|dceadb|f4e7cc|dae5ec|f4dcda)\b/gi;

const BAMBOO_DOWEL_FENCE_REGEX =
  /\b(?:cafeWallFlute|backShelf|bamboo|dowel|picket|fence|railing|fluteGeo|fluteMat|wallSlat|oakSlat|woodSlat)\b|\bribCount\s*=\s*(?:1\d|2\d)\b/gi;

const NATIVE_SELECT_REGEX = /<select\b|createElement\(\s*["']select["']\s*\)/gi;

const NAKED_CHECKBOX_REGEX =
  /<input\b[^>]*\btype\s*=\s*["']checkbox["']|\btype\s*=\s*["']checkbox["']/gi;

const BORDER_1PX_SOLID_REGEX =
  /\bborder(?:-(?:top|right|bottom|left))?\s*:\s*1px\s+solid\b/gi;

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(css|ts|tsx|html)$/.test(entry.name)) {
      results.push(path.normalize(full));
    }
  }
  return results;
}

function stripCommentsPreserveLines(source, isHtml) {
  if (isHtml) {
    return source.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
  }
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:\\])\/\/[^\n]*/g,
      (m, prefix) => `${prefix}${" ".repeat(m.length - prefix.length)}`,
    );
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function matchesScope(normalizedRel) {
  if (AUDIT_SCOPE === "all") return true;
  if (AUDIT_SCOPE === "app") {
    return (
      normalizedRel === "index.html" ||
      normalizedRel === "src/main.ts" ||
      normalizedRel.startsWith("src/app/")
    );
  }
  if (AUDIT_SCOPE === "ui") {
    return normalizedRel.startsWith("src/ui/") || normalizedRel.startsWith("src/styles/");
  }
  if (AUDIT_SCOPE === "scene3d") {
    return normalizedRel.startsWith("src/scene3d/");
  }
  return true;
}

function addRegexViolations(violations, opts) {
  const { text, relPath, ticket, ruleId, label, regex } = opts;
  regex.lastIndex = 0;
  let match = regex.exec(text);
  while (match !== null) {
    violations.push({
      ticket,
      ruleId,
      file: relPath,
      line: lineNumberAt(text, match.index),
      message: `${label} -> "${match[0].trim()}"`,
    });
    match = regex.exec(text);
  }
}

/**
 * Return the active enclosing `@media (...)` prelude (if any) at `offset` in CSS text
 * by walking brace depth from the start of the stylesheet.
 */
function enclosingMediaPrelude(text, offset) {
  const stack = [];
  let i = 0;
  while (i < offset) {
    const ch = text[i];
    if (ch === "{") {
      // Capture prelude back to previous '{', '}', or ';'
      let start = i - 1;
      while (start >= 0 && text[start] !== "{" && text[start] !== "}" && text[start] !== ";") {
        start -= 1;
      }
      const prelude = text.slice(start + 1, i).trim();
      stack.push(prelude);
    } else if (ch === "}") {
      stack.pop();
    }
    i += 1;
  }
  return stack.filter((p) => p.startsWith("@media")).join(" ");
}

/**
 * Inspect `.bt-home-stage` and `.bt-stage-frame` declaration blocks in `layout.css`
 * for cramped portrait mobile stage heights (`BT-080`).
 */
function auditMobileStageHeights(text, relPath, violations) {
  const blockRegex = /(\.(?:bt-home-stage|bt-stage-frame))\s*\{([^{}]*)\}/g;
  let match = blockRegex.exec(text);
  while (match !== null) {
    const selector = match[1];
    const body = match[2];
    const blockStart = match.index;
    const blockLine = lineNumberAt(text, blockStart);
    const mediaCtx = enclosingMediaPrelude(text, blockStart);
    const inShortLandscape = /orientation\s*:\s*landscape/.test(mediaCtx);

    // Check fixed `height: <N>px`
    for (const hMatch of body.matchAll(/(?:^|[;\s])height\s*:\s*(\d+(?:\.\d+)?)px\b/gi)) {
      const px = Number.parseFloat(hMatch[1]);
      if (px > 0 && px < 240) {
        violations.push({
          ticket: "BT-080",
          ruleId: "cramped-mobile-3d-stage",
          file: relPath,
          line: blockLine,
          message: `Cramped 3D stage fixed height on ${selector} (${px}px < 240px flagship floor)`,
        });
      }
    }

    // Check `max-height: <N>px`
    for (const mhMatch of body.matchAll(/\bmax-height\s*:\s*(\d+(?:\.\d+)?)px\b/gi)) {
      const px = Number.parseFloat(mhMatch[1]);
      if (px > 0 && px < 260) {
        violations.push({
          ticket: "BT-080",
          ruleId: "cramped-mobile-3d-stage",
          file: relPath,
          line: blockLine,
          message: `Cramped 3D stage max-height cap on ${selector} (${px}px < 260px flagship floor)`,
        });
      }
    }

    // Check portrait `min-height: <N>px` (skip `min-height: 0` flex/grid resets and short landscape rules)
    if (!inShortLandscape) {
      for (const minMatch of body.matchAll(/\bmin-height\s*:\s*(\d+(?:\.\d+)?)px\b/gi)) {
        const px = Number.parseFloat(minMatch[1]);
        if (px > 0 && px < 220) {
          violations.push({
            ticket: "BT-080",
            ruleId: "cramped-mobile-3d-stage",
            file: relPath,
            line: blockLine,
            message: `Cramped portrait 3D stage min-height on ${selector} (${px}px < 220px flagship floor)`,
          });
        }
      }
    }

    match = blockRegex.exec(text);
  }
}

function main() {
  const files = walkFiles(SRC_DIR);
  const indexHtml = path.normalize(path.join(ROOT, "index.html"));
  if (fs.existsSync(indexHtml)) files.push(indexHtml);

  const violations = [];
  const borderCountsByFile = [];
  let totalBorders = 0;

  for (const filePath of files) {
    const relPath = path.relative(ROOT, filePath).replace(/\\/g, "/");
    if (!matchesScope(relPath)) continue;

    const raw = fs.readFileSync(filePath, "utf8");
    const text = stripCommentsPreserveLines(raw, relPath.endsWith(".html"));

    // 1 & 2. BT-078: Zero native OS <select> and zero naked <input type="checkbox"> in src/ui/**
    if (relPath.startsWith("src/ui/")) {
      addRegexViolations(violations, {
        text,
        relPath,
        ticket: "BT-078",
        ruleId: "no-native-select",
        label: "Native OS <select> banned — use custom accessible segmented/sheet picker",
        regex: NATIVE_SELECT_REGEX,
      });
      addRegexViolations(violations, {
        text,
        relPath,
        ticket: "BT-078",
        ruleId: "no-naked-checkbox",
        label: 'Naked <input type="checkbox"> banned — use custom ARIA role="switch" / toggle chip',
        regex: NAKED_CHECKBOX_REGEX,
      });
    }

    // 3. BT-077: Zero dingy khaki-cardboard surface hexes anywhere in styles, 3D, app, UI, or index.html
    if (
      relPath.startsWith("src/styles/") ||
      relPath.startsWith("src/scene3d/") ||
      relPath.startsWith("src/app/") ||
      relPath.startsWith("src/ui/") ||
      relPath === "index.html"
    ) {
      addRegexViolations(violations, {
        text,
        relPath,
        ticket: "BT-077",
        ruleId: "no-khaki-cardboard-hex",
        label: "Dingy khaki-cardboard hex banned — use locked #F9F7F3 / #F1EFEA / #FFFFFF / #FCFBF9 surfaces",
        regex: KHAKI_CARDBOARD_REGEX,
      });
    }

    // 4. BT-077: Zero hospital-blue-white (#f4f8f8), legacy dark canopy (#2a4a3a), or 6-hue pastel Tailwind badge hexes
    if (
      relPath.startsWith("src/styles/") ||
      relPath.startsWith("src/ui/") ||
      relPath.startsWith("src/app/") ||
      relPath === "index.html"
    ) {
      addRegexViolations(violations, {
        text,
        relPath,
        ticket: "BT-077",
        ruleId: "no-banned-palette-hex",
        label: "Banned hospital-blue-white / legacy canopy / pastel rainbow hex — use locked Phase 2 palette",
        regex: BANNED_PALETTE_HEX_REGEX,
      });
    }

    if (relPath === "src/styles/tokens.css") {
      // Count distinct non-alias literal wash definitions (ignores `var(--...)` compatibility aliases)
      const washTokens = [...text.matchAll(/(--accent-[a-z0-9-]+-wash)\s*:\s*([^;]+);/gi)]
        .map((m) => ({
          name: m[1],
          value: m[2].trim(),
          line: lineNumberAt(text, m.index),
        }))
        .filter((t) => !/^var\s*\(/i.test(t.value));
      const uniqueWashValues = new Set(washTokens.map((t) => t.value.toLowerCase()));
      if (uniqueWashValues.size > MAX_ACCENT_WASH_TOKENS) {
        violations.push({
          ticket: "BT-077",
          ruleId: "excessive-accent-washes",
          file: relPath,
          line: washTokens[0].line,
          message: `Found ${uniqueWashValues.size} distinct --accent-*-wash colors (${washTokens.map((t) => `${t.name}=${t.value}`).join(", ")}); max allowed is ${MAX_ACCENT_WASH_TOKENS} (Hero Terracotta + Quiet Sage + Triggered Error)`,
        });
      }
    }

    // 5. BT-079: Anti-wireframe 1px solid border budget across src/styles/**
    if (relPath.startsWith("src/styles/") && relPath.endsWith(".css")) {
      const matches = [...text.matchAll(BORDER_1PX_SOLID_REGEX)];
      const count = matches.length;
      totalBorders += count;
      borderCountsByFile.push({ file: relPath, count });
      if (count > MAX_BORDERS_PER_CSS_FILE) {
        violations.push({
          ticket: "BT-079",
          ruleId: "wireframe-border-file-cap",
          file: relPath,
          line: matches[0] ? lineNumberAt(text, matches[0].index) : 1,
          message: `Excessive wireframe 1px solid borders: ${count} declarations (cap <= ${MAX_BORDERS_PER_CSS_FILE} per CSS file; use tonal surface elevation & 3-layer warm ambient shadow)`,
        });
      }
    }

    // 6. BT-080: Zero bamboo/dowel picket fence geometry in src/scene3d/**
    if (relPath.startsWith("src/scene3d/")) {
      addRegexViolations(violations, {
        text,
        relPath,
        ticket: "BT-080",
        ruleId: "no-bamboo-dowel-fence",
        label: "Bamboo/dowel picket fence or backShelf geometry banned — replace with smooth architectural studio cyclorama",
        regex: BAMBOO_DOWEL_FENCE_REGEX,
      });
    }

    // 7. BT-080: Heroic mobile 3D stage height guard in src/styles/layout.css
    if (relPath === "src/styles/layout.css") {
      auditMobileStageHeights(text, relPath, violations);
    }
  }

  if ((AUDIT_SCOPE === "all" || AUDIT_SCOPE === "ui") && totalBorders > MAX_BORDERS_TOTAL) {
    const breakdown = borderCountsByFile.map((b) => `${path.basename(b.file)}=${b.count}`).join(", ");
    violations.push({
      ticket: "BT-079",
      ruleId: "wireframe-border-total-cap",
      file: "src/styles/",
      line: 1,
      message: `Total 1px solid borders across src/styles/** is ${totalBorders} (${breakdown}); Phase 2 cap is <= ${MAX_BORDERS_TOTAL}`,
    });
  }

  const byTicket = violations.reduce((acc, item) => {
    acc[item.ticket] = (acc[item.ticket] ?? 0) + 1;
    return acc;
  }, {});

  if (JSON_MODE) {
    console.log(
      JSON.stringify(
        {
          ok: violations.length === 0,
          scope: AUDIT_SCOPE,
          totalViolations: violations.length,
          byTicket,
          borderCountsByFile,
          totalBorders,
          violations,
        },
        null,
        2,
      ),
    );
    process.exit(violations.length === 0 ? 0 : 1);
  }

  if (violations.length > 0) {
    console.error(
      `[verify:flagship:${AUDIT_SCOPE}] FAILED — ${violations.length} Phase 2 Flagship violation(s) detected:`,
    );
    const ticketSummary = Object.entries(byTicket)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ticket, count]) => `${ticket}=${count}`)
      .join(" | ");
    console.error(`  Summary: ${ticketSummary}`);
    for (const v of violations) {
      console.error(`  - [${v.ticket} / ${v.ruleId}] ${v.file}:${v.line} — ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `[verify:flagship:${AUDIT_SCOPE}] PASS — 0 native <select>/checkboxes, 0 khaki/hospital/pastel/legacy-canopy hexes, 0 bamboo-fence meshes, heroic mobile 3D stage heights, and wireframe borders within cap (${totalBorders}/${MAX_BORDERS_TOTAL}).`,
  );
}

main();
