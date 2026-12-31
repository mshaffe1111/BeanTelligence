#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const scopeArg = process.argv.find((arg) => arg.startsWith("--scope="));
const AUDIT_SCOPE = scopeArg ? scopeArg.slice("--scope=".length) : "all";

const UNIVERSAL_RULES = [
  {
    id: "pill-border-radius",
    label: "Pill-slop border-radius (999px/9999px)",
    regex: /border-radius\s*:\s*(?:999|9999)px|borderRadius\s*=\s*["'](?:999|9999)px["']/gi,
  },
  {
    id: "radius-pill-token",
    label: "Banned pill CSS token (--radius-pill)",
    regex: /--radius-pill\b/g,
  },
  {
    id: "backdrop-blur",
    label: "Banned frosted glassmorphism (backdrop-filter: blur)",
    regex: /backdrop-filter\s*:\s*blur\s*\(/gi,
  },
  {
    id: "transition-all",
    label: "Banned wildcard transition (transition: all)",
    regex: /transition\s*:\s*all\b/gi,
  },
  {
    id: "banned-default-fonts",
    label: "Banned generic AI or deprecated font family (Inter / Roboto / Space Grotesk / Bricolage Grotesque)",
    regex:
      /font-family[^;\n]*\b(?:Inter|Roboto|Space\s+Grotesk|Bricolage\s+Grotesque)\b|family=Bricolage\+Grotesque/gi,
  },
  {
    id: "banned-indigo-purple-hex",
    label: "Banned AI-slop indigo/violet hex (#6366f1 / #8b5cf6 / #7c3aed / #4f46e5 / #a855f7)",
    regex: /#(?:6366f1|8b5cf6|7c3aed|4f46e5|a855f7)\b/gi,
  },
  {
    id: "emoji-ui-slop",
    label: "Banned emoji UI icon",
    regex: /[✨🚀⚡☕🔥🎉💡🤖]/gu,
  },
  {
    id: "stock-icon-pack",
    label: "Banned stock icon library import",
    regex: /["'](?:lucide-react|lucide|@heroicons\/|@fortawesome\/|font-awesome|react-icons|@tabler\/icons)/gi,
  },
];

const UI_AND_STYLE_RULES = [
  {
    id: "neo-brutalist-black-border",
    label: "Banned Neo-Brutalist thick dark border (2px solid dark ink/black)",
    regex:
      /border(?:-(?:top|right|bottom|left))?\s*:\s*(?:2px|var\(--border-width\))\s+solid\s+(?:#000(?:000)?|#14211d|#1b1410|black|var\(--color-(?:ink|border)\))/gi,
  },
  {
    id: "neo-brutalist-comic-shadow",
    label: "Banned hard offset Neo-Brutalist comic shadow (0 2px..4px 0 dark ink)",
    regex:
      /box-shadow\s*:\s*0\s+[2-4]px\s+0\s+(?:#000(?:000)?|#14211d|#1b1410|black|var\(--color-ink\))/gi,
  },
  {
    id: "decorative-circle-bullet",
    label: "Banned decorative hollow/solid circle bullet tag (○ / ● / ◉)",
    regex: /[○●◉]/gu,
  },
  {
    id: "brown-tan-cappuccino-surface",
    label: "Banned brownish/tannish/cappuccino surface hex (#FAF8F4 / #F0EBE3 / #F4E9D8 / #F5EFE6)",
    regex: /#(?:faf8f4|f0ebe3|f4e9d8|f5efe6)\b/gi,
  },
];

const HOME_SHELF_RULES = [
  {
    id: "home-stale-scene3d-line",
    label: "HomeShelf must use route-isolated homeGreetingLine (never scene3d.beanjaminLine)",
    regex: /\bscene3d\.beanjaminLine\b/g,
  },
  {
    id: "home-vault-export-clutter",
    label: "Import/Export vault chrome must live in Settings/Vault drawer, not HomeShelf root",
    regex: /data-home-export|Export v6 JSON|Export CSV/gi,
  },
  {
    id: "home-coffee-list-wall",
    label: "Front Door (HomeShelf.ts) must NOT render a scrolling coffee-card list wall",
    regex: /\b(?:coffee-shelf-grid|bt-shelf-grid|bt-coffee-sleeve)\b|\bvm\.coffees\.map\s*\(|\bfiltered\.map\s*\(/g,
  },
];

const NO_CREEPY_BEAN_RULES = [
  {
    id: "creepy-beanjamin-glb",
    label: "Creepy beanjamin.glb is permanently retired — do not load in BrewStage3D or index.html",
    regex: /beanjamin\.glb|BeanjaminController|preloadBeanjaminModel/g,
  },
];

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
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, prefix) => `${prefix}${" ".repeat(m.length - prefix.length)}`);
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function main() {
  const files = walkFiles(SRC_DIR);
  const indexHtml = path.normalize(path.join(ROOT, "index.html"));
  if (fs.existsSync(indexHtml)) files.push(indexHtml);

  const failures = [];
  const deferredPeerFindings = [];

  for (const filePath of files) {
    const relPath = path.relative(ROOT, filePath);
    const normalizedRel = relPath.replace(/\\/g, "/");
    const inAppScope =
      normalizedRel === "index.html" ||
      normalizedRel === "src/main.ts" ||
      normalizedRel.startsWith("src/app/");

    const isUiOrStyle =
      normalizedRel.startsWith("src/styles/") ||
      normalizedRel.startsWith("src/ui/") ||
      normalizedRel === "index.html";
    const isHomeShelf = normalizedRel === "src/ui/screens/HomeShelf.ts";
    const isStageOrHtml =
      normalizedRel === "src/scene3d/BrewStage3D.ts" ||
      normalizedRel === "index.html" ||
      normalizedRel === "src/app/stageBridge.ts";

    const activeRules = [...UNIVERSAL_RULES];
    if (isUiOrStyle) activeRules.push(...UI_AND_STYLE_RULES);
    if (isHomeShelf) activeRules.push(...HOME_SHELF_RULES);
    if (isStageOrHtml) activeRules.push(...NO_CREEPY_BEAN_RULES);

    const rawText = fs.readFileSync(filePath, "utf8");
    const text = stripCommentsPreserveLines(rawText, filePath.endsWith(".html"));
    for (const rule of activeRules) {
      rule.regex.lastIndex = 0;
      let match = rule.regex.exec(text);
      while (match !== null) {
        const line = lineNumberAt(text, match.index);
        const msg = `${relPath}:${line} [${rule.id}] ${rule.label} -> "${match[0]}"`;
        if (AUDIT_SCOPE === "app" && !inAppScope) {
          deferredPeerFindings.push(msg);
        } else {
          failures.push(msg);
        }
        match = rule.regex.exec(text);
      }
    }
  }

  if (failures.length > 0) {
    console.error(`ANTI-SLOP AUDIT FAILED (${failures.length} violation(s)):`);
    for (const item of failures) {
      console.error(`  - ${item}`);
    }
    process.exit(1);
  }

  const deferredNote =
    deferredPeerFindings.length > 0
      ? ` (${deferredPeerFindings.length} peer Sprint-3 finding(s) tracked for full-repo gate)`
      : "";
  console.log(
    `[verify:anti-slop:${AUDIT_SCOPE}] PASS — ${files.length} files scanned, 0 coffee-wall/brown-tan/creepy-bean/pill/Neo-Brutalist/circle-bullet/stale-home/vault-clutter/blur/emoji/stock-icon violations.${deferredNote}`,
  );
}

main();
