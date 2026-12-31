#!/usr/bin/env node
/**
 * BeanTelligence — Automated Multi-Viewport Layout, Touch-Target & 3D-Stage Geometry Audit
 * (`npm run verify:geometry`)
 *
 * Drives local headless Edge/Chrome via native CDP over Node's built-in WebSocket (0 npm deps)
 * across target mobile & desktop viewports (`360x780`, `390x844`, `844x390`, `1280x800`, `1440x900`)
 * and all 8 SPA routes (including `#/lab` Coffee Lab SVG quality checks) using `?qa=1` sandbox mode
 * so user `localStorage` is never touched.
 *
 * Checks per (viewport, route):
 *  - 0 horizontal overflow (`scrollWidth <= innerWidth + 1`)
 *  - 0 runtime native `<select>` and `<input type="checkbox">` controls (`BT-078`)
 *  - WCAG 2.2 AA (`>= 24px` hard floor) & Apple HIG (`>= 44px` flagship target) touch-target telemetry
 *  - 3D `<canvas>` presence, dimensions, viewport share, and zero SVG fallback on `#/home` & `#/brew` (`BT-080`)
 *  - Zero clipped/off-screen interactive buttons in topbar / HUD / nav and zero overlapping sibling HUD controls
 *  - Zero-scroll Front Door (`#/home`) & zero runtime console/page errors
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const args = process.argv.slice(2);
const urlArg = args.find((a) => a.startsWith("--url="));
const BASE_URL = (urlArg ? urlArg.slice("--url=".length) : "http://localhost:5173/?qa=1").split("#")[0];
const JSON_MODE = args.includes("--json");
const STRICT_44PX = args.includes("--strict-44px");
const BASELINE_ONLY = args.includes("--baseline");
const SOFTWARE_GL = args.includes("--software-gl");

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 780, mobile: true, dpr: 2 },
  { name: "mobile-390", width: 390, height: 844, mobile: true, dpr: 2 },
  { name: "landscape-844", width: 844, height: 390, mobile: true, dpr: 2 },
  { name: "laptop-1280", width: 1280, height: 800, mobile: false, dpr: 1 },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false, dpr: 1 },
];

const ROUTES = ["home", "shelf", "gear", "brew", "shop", "entry", "cupping", "dial-in", "lab"];

function findBrowserBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.EDGE_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function killBrowserTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === "win32" && child.pid) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGKILL");
    }
  } catch {
    // Best-effort cleanup
  }
}

async function launchHeadlessBrowser(binaryPath, userDataDir) {
  const glArgs = SOFTWARE_GL
    ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    : ["--use-gl=angle", "--enable-unsafe-swiftshader"];
  const child = spawn(
    binaryPath,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-sync",
      "--mute-audio",
      ...glArgs,
      "--ignore-gpu-blocklist",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const port = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for headless CDP port. stderr:\n${stderrBuf}`));
    }, 12000);

    child.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        resolve(Number.parseInt(match[1], 10));
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Headless browser exited prematurely with code ${code}. stderr:\n${stderrBuf}`));
    });
  });

  return { child, port };
}

async function openFreshPageTarget(port) {
  let res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!res.ok) {
    res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`);
  }
  const pageTarget = await res.json();
  if (!pageTarget?.webSocketDebuggerUrl || !pageTarget?.id) {
    throw new Error("Could not open a fresh CDP page target.");
  }
  return pageTarget;
}

async function closePageTarget(port, targetId) {
  try {
    await fetch(`http://127.0.0.1:${port}/json/close/${targetId}`);
  } catch {
    // Best-effort target close
  }
}

async function createCdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", (err) => reject(err), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener("close", () => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("CDP WebSocket closed while command was in flight."));
    }
    pending.clear();
  });

  ws.addEventListener("message", (event) => {
    const payload = JSON.parse(String(event.data));
    if (typeof payload.id === "number") {
      const entry = pending.get(payload.id);
      if (entry) {
        pending.delete(payload.id);
        clearTimeout(entry.timer);
        if (payload.error) {
          entry.reject(new Error(`CDP ${payload.error.message}`));
        } else {
          entry.resolve(payload.result);
        }
      }
      return;
    }
    if (payload.method) {
      const set = listeners.get(payload.method);
      if (set) {
        for (const fn of set) fn(payload.params);
      }
    }
  });

  return {
    send(method, params = {}, timeoutMs = 18000) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`CDP command "${method}" timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
    },
    close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Pure DOM geometry evaluation expression executed inside the page.
 * Exportable / reusable in browser verification harnesses.
 */
export function buildGeometryProbeExpression(routeName) {
  return `(() => {
    const route = ${JSON.stringify(routeName)};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docEl = document.documentElement;
    const scrollWidth = docEl.scrollWidth;
    const scrollHeight = docEl.scrollHeight;
    const horizontalOverflowPx = Math.max(0, Math.round(scrollWidth - vw));

    const isVisible = (el) => {
      if (!el || !el.isConnected) return false;
      if (el.closest('[hidden]')) return false;
      if (el.classList?.contains('kp-sr-only') || el.classList?.contains('sr-only')) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number.parseFloat(style.opacity) === 0) {
        return false;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 1.5 && r.height <= 1.5 && style.overflow === 'hidden') return false;
      return r.width > 0.5 && r.height > 0.5;
    };

    const describeEl = (el) => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? '#' + el.id : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
        : '';
      const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 28);
      return tag + id + cls + (label ? '["' + label + '"]' : '');
    };

    const nativeSelects = [...document.querySelectorAll('select')]
      .filter((el) => !el.closest('[hidden]'))
      .map(describeEl);
    const nativeCheckboxes = [...document.querySelectorAll('input[type="checkbox"]')]
      .filter((el) => !el.closest('[hidden]'))
      .map(describeEl);

    const interactiveSelector =
      'button, a[href], input:not([type="hidden"]), select, summary, [role="button"], [role="switch"], [role="tab"], [role="option"]';
    const interactiveEls = [...document.querySelectorAll(interactiveSelector)].filter(isVisible);

    const under24 = [];
    const under44 = [];
    const clippedRight = [];
    const collapsedButtons = [];
    for (const el of interactiveEls) {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width * 10) / 10;
      const h = Math.round(r.height * 10) / 10;
      if (w < 23.5 || h < 23.5) {
        under24.push({ el: describeEl(el), w, h });
      } else if (!(el instanceof SVGElement) && (h < 43.5 || w < 43.5)) {
        under44.push({ el: describeEl(el), w, h });
      }
      if (r.right > vw + 2) {
        clippedRight.push({ el: describeEl(el), right: Math.round(r.right), vw });
      }
    }

    // S7-M4-DRAWER-SCROLLLOCK-AUDIT: Catch any actively rendered primary button collapsed to 0px
    const hasHiddenAncestor = (el) => {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        if (cur.hasAttribute('hidden') || cur.classList?.contains('kp-hidden')) return true;
        const s = getComputedStyle(cur);
        if (s.display === 'none' || s.visibility === 'hidden') return true;
        cur = cur.parentElement;
      }
      return false;
    };
    for (const btn of document.querySelectorAll('.bt-intent-btn, .bt-btn, .bt-coffee-picker__trigger, .bt-nav__item')) {
      if (!btn.isConnected || hasHiddenAncestor(btn)) continue;
      const r = btn.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) {
        collapsedButtons.push({ el: describeEl(btn), w: Math.round(r.width), h: Math.round(r.height) });
      }
    }

    // Check overlapping sibling controls in topbar, stage HUD, and camera dock
    const hudOverlaps = [];
    const checkGroup = (containerSelector) => {
      const root = document.querySelector(containerSelector);
      if (!root || !isVisible(root)) return;
      const items = [...root.querySelectorAll('button, a[href], [role="button"]')].filter(isVisible);
      for (let i = 0; i < items.length; i++) {
        const a = items[i].getBoundingClientRect();
        for (let j = i + 1; j < items.length; j++) {
          const b = items[j].getBoundingClientRect();
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ix > 2 && iy > 2) {
            hudOverlaps.push({
              group: containerSelector,
              a: describeEl(items[i]),
              b: describeEl(items[j]),
              overlapPx: Math.round(ix) + 'x' + Math.round(iy),
            });
          }
        }
      }
    };
    checkGroup('.bt-topbar');
    checkGroup('.bt-stage-hud');
    checkGroup('.bt-stage-cam-dock');

    // BT-097 / Milestone 4: Inner prompt scrollbar guard on #/brew (.bt-timer-cue)
    const cueScrollbars = [];
    if (route === 'brew') {
      for (const cue of document.querySelectorAll('.bt-timer-cue')) {
        if (!isVisible(cue)) continue;
        const overflowY = Math.round(cue.scrollHeight - cue.clientHeight);
        if (overflowY > 4) {
          cueScrollbars.push({
            el: describeEl(cue),
            scrollHeight: Math.round(cue.scrollHeight),
            clientHeight: Math.round(cue.clientHeight),
            overflowY,
          });
        }
      }
    }

    // Milestone 4: Horizontal text clipping / ellipsis guard on primary headings, stage hints & tabs
    const clippedTexts = [];
    for (const el of document.querySelectorAll('[data-stage-orbit-hint], [data-studio-coffee-name], .bt-tab')) {
      if (!isVisible(el)) continue;
      const overflowX = Math.round(el.scrollWidth - el.clientWidth);
      if (overflowX > 2) {
        clippedTexts.push({
          el: describeEl(el),
          scrollWidth: Math.round(el.scrollWidth),
          clientWidth: Math.round(el.clientWidth),
          overflowX,
        });
      }
    }

    // Milestone 4: Zero duplicate visible Brew Size labels or water sliders on #/gear
    let duplicateBrewSize = null;
    if (route === 'gear') {
      const gearRoot = document.querySelector('[data-screen="gear"]') || document;
      const visibleBrewSizeLabels = [
        ...new Set(
          [...gearRoot.querySelectorAll('label, [data-water-label]')]
            .filter(isVisible)
            .filter((el) => /brew\\s*size/i.test((el.textContent || '').replace(/\\s+/g, ' ').trim())),
        ),
      ];
      const visibleWaterSliders = [...gearRoot.querySelectorAll('input[type="range"]')]
        .filter(isVisible)
        .filter((el) =>
          /water|brew\\s*size/i.test((el.id || '') + ' ' + (el.getAttribute('aria-label') || '')),
        );
      if (visibleBrewSizeLabels.length > 1 || visibleWaterSliders.length > 1) {
        duplicateBrewSize = {
          labelCount: visibleBrewSizeLabels.length,
          labels: visibleBrewSizeLabels.map(describeEl),
          sliderCount: visibleWaterSliders.length,
          sliders: visibleWaterSliders.map(describeEl),
        };
      }
    }

    // S7-M4-PLATFORM-POLISH: Zero nested cards-in-cards (.kp-panel .kp-panel) & zero nested buttons
    const nestedCards = [...document.querySelectorAll('.kp-panel .kp-panel')]
      .filter(isVisible)
      .map(describeEl);
    const nestedButtons = [...document.querySelectorAll('button button')]
      .filter(isVisible)
      .map(describeEl);

    // S7-M4-CONTRAST-AND-STATE-AUDIT: Live computed WCAG luminance contrast (>= 3.0:1) & >= 11px font floor
    const parseColor = (str) => {
      if (!str || str === 'transparent' || str === 'none') return null;
      const rgb = str.match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)/i);
      if (rgb) {
        return {
          r: Number(rgb[1]),
          g: Number(rgb[2]),
          b: Number(rgb[3]),
          a: rgb[4] !== undefined ? Number(rgb[4]) : 1,
        };
      }
      const srgb = str.match(/color\\(\\s*srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\s*\\)/i);
      if (srgb) {
        return {
          r: Number(srgb[1]) * 255,
          g: Number(srgb[2]) * 255,
          b: Number(srgb[3]) * 255,
          a: srgb[4] !== undefined ? Number(srgb[4]) : 1,
        };
      }
      return null;
    };
    const compositeOver = (fg, bg) => {
      const a = Math.max(0, Math.min(1, fg.a));
      return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      };
    };
    const extractGradientBg = (bgImg) => {
      if (!bgImg || bgImg === 'none' || !bgImg.includes('gradient')) return null;
      const stops = [...bgImg.matchAll(/rgba?\\(\\s*[\\d.]+[,\\s]+[\\d.]+[,\\s]+[\\d.]+(?:\\s*[,/]\\s*[\\d.]+)?\\s*\\)/gi)]
        .map((m) => parseColor(m[0]))
        .filter((c) => c && c.a > 0.05);
      if (stops.length === 0) return null;
      const sum = stops.reduce(
        (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b, a: acc.a + c.a }),
        { r: 0, g: 0, b: 0, a: 0 },
      );
      return {
        r: sum.r / stops.length,
        g: sum.g / stops.length,
        b: sum.b / stops.length,
        a: sum.a / stops.length,
      };
    };
    const resolveEffectiveBg = (el) => {
      const layers = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const st = getComputedStyle(cur);
        const bgC = parseColor(st.backgroundColor);
        if (bgC && bgC.a > 0.01) {
          layers.push(bgC);
          if (bgC.a >= 0.99) break;
        } else {
          const gradC = extractGradientBg(st.backgroundImage);
          if (gradC && gradC.a > 0.01) {
            layers.push(gradC);
            if (gradC.a >= 0.99) break;
          }
        }
        cur = cur.parentElement;
      }
      let out = { r: 246, g: 243, b: 236, a: 1 }; // Sunlit Cream canvas fallback (#F6F3EC)
      for (let i = layers.length - 1; i >= 0; i -= 1) {
        out = compositeOver(layers[i], out);
      }
      return out;
    };
    const relLum = (c) => {
      const ch = (v) => {
        const s = Math.max(0, Math.min(255, v)) / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    };
    const contrastRatio = (c1, c2) => {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const toHex = (c) =>
      '#' +
      [c.r, c.g, c.b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('');

    const lowContrastViolations = [];
    const tinyFontViolations = [];
    for (const el of document.querySelectorAll('button, h1, h2, input, .kp-label')) {
      if (!isVisible(el)) continue;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      const isInput = el.tagName === 'INPUT';
      if (isInput) {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (t === 'range' || t === 'hidden' || t === 'file' || t === 'checkbox' || t === 'radio') {
          continue;
        }
      }
      const textSample = (isInput ? el.value || el.placeholder || '' : el.textContent || '')
        .replace(/\\s+/g, ' ')
        .trim();
      if (!textSample) continue;

      const st = getComputedStyle(el);
      const fontPx = Number.parseFloat(st.fontSize);
      if (Number.isFinite(fontPx) && fontPx > 0 && fontPx < 10.95) {
        tinyFontViolations.push({
          el: describeEl(el),
          fontSizePx: Math.round(fontPx * 10) / 10,
        });
      }

      const rawFg = parseColor(st.color);
      if (!rawFg || rawFg.a <= 0.05) continue;
      const bg = resolveEffectiveBg(el);
      const fg = rawFg.a < 0.99 ? compositeOver(rawFg, bg) : rawFg;
      const ratio = contrastRatio(fg, bg);
      if (ratio < 3.0) {
        lowContrastViolations.push({
          el: describeEl(el),
          ratio: Math.round(ratio * 100) / 100,
          fg: toHex(fg),
          bg: toHex(bg),
        });
      }
    }

    // BT-098: On #/brew, ensure .bt-stage-hud renders 0 bottom-docked overlays colliding with 3D scale/Beanjamin
    const brewHudBottomOverlays = [];
    if (route === 'brew') {
      const frame = document.querySelector('.bt-stage-frame');
      const hud = document.querySelector('.bt-stage-hud');
      if (frame && hud && isVisible(frame) && isVisible(hud)) {
        const sr = frame.getBoundingClientRect();
        const cutoffY = sr.top + sr.height * 0.55;
        const candidates = [
          ...hud.querySelectorAll('[data-hud-step-card], [data-scale-jumbo-card], .bt-scale-jumbo, :scope > *'),
        ];
        const seen = new Set();
        for (const el of candidates) {
          if (seen.has(el) || !isVisible(el) || hasHiddenAncestor(el)) continue;
          seen.add(el);
          const r = el.getBoundingClientRect();
          const isBottomCard =
            el.matches('[data-hud-step-card], [data-scale-jumbo-card], .bt-scale-jumbo') ||
            (r.height < sr.height * 0.65 && r.top > cutoffY);
          if (isBottomCard) {
            brewHudBottomOverlays.push({
              el: describeEl(el),
              top: Math.round(r.top),
              cutoffY: Math.round(cutoffY),
            });
          }
        }
      }
    }

    // BT-099 / BT-100: On #/shop, ensure at most 1 drink rating control group (no Good/Okay + 1-5 star double-rating)
    let shopDoubleRating = null;
    if (route === 'shop') {
      const shopRoot = document.querySelector('[data-screen="shop"]') || document;
      const overallBtns = [...shopRoot.querySelectorAll('[data-shop-overall]')].filter(
        (el) => !el.closest('[hidden]'),
      );
      const starBtns = [...shopRoot.querySelectorAll('[data-shop-star]')].filter(
        (el) => !el.closest('[hidden]'),
      );
      if (overallBtns.length > 0 && starBtns.length > 0) {
        shopDoubleRating = {
          overallCount: overallBtns.length,
          starCount: starBtns.length,
        };
      }
    }

    // BT-099 / Sprint 13 BT-134: On #/cupping Quick Taste, verify primary 1-Card Taste+Fix CTA
    // (#bt-taste-save-and-fix) sits cleanly above .bt-nav at scrollY = 0 and .bt-taste-pad__readout is visible
    let cuppingReadout = null;
    if (route === 'cupping') {
      const saveFixCta = document.querySelector('[data-screen="cupping"] #bt-taste-save-and-fix');
      const readout = document.querySelector('[data-screen="cupping"] .bt-taste-pad__readout');
      const nav = document.querySelector('.bt-nav');
      const primaryEl = saveFixCta || readout;
      if (primaryEl && isVisible(primaryEl) && nav && isVisible(nav)) {
        const rr = primaryEl.getBoundingClientRect();
        const nr = nav.getBoundingClientRect();
        cuppingReadout = {
          visible: true,
          padReadoutVisible: Boolean(readout && isVisible(readout)),
          targetId: primaryEl.id || '.bt-taste-pad__readout',
          scrollY: Math.round(window.scrollY || 0),
          readoutBottom: Math.round(rr.bottom),
          navTop: Math.round(nr.top),
          overflowBelowNavPx: Math.round(rr.bottom - nr.top),
        };
      } else {
        cuppingReadout = {
          visible: Boolean(primaryEl && isVisible(primaryEl)),
          padReadoutVisible: Boolean(readout && isVisible(readout)),
          targetId: primaryEl?.id || '.bt-taste-pad__readout',
          scrollY: Math.round(window.scrollY || 0),
          readoutBottom: 0,
          navTop: 0,
          overflowBelowNavPx: 0,
        };
      }
    }

    // Sprint 9 & 10 (#/lab): SVG NaN/Infinity, rendered pixel font-size >= 11.5px (rect.height >= 10px),
    // zero '...' ellipsis truncation, zero overlapping sibling <svg> text boxes,
    // BT-114 SCA Control Chart marker-vs-label clearance, zero NaN/Infinity DOM text, and >= 44px HTML controls
    let labSvgAudit = null;
    if (
      route === 'lab' ||
      route === 'lab-loaded' ||
      route === 'lab-loaded-control' ||
      route.startsWith('lab-calculators') ||
      route.startsWith('lab-tools')
    ) {
      const labRoot = document.querySelector('[data-screen="lab"]') || document.querySelector('main') || document;
      const svgAttrNames = ['d', 'points', 'cx', 'cy', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'r', 'rx', 'ry', 'width', 'height', 'viewBox', 'transform'];
      const nanSvgAttrs = [];
      const tinySvgTexts = [];
      const ellipsisSvgTexts = [];
      const overlappingSvgTexts = [];
      const markerTextCollisions = [];
      const nanDomTexts = [];
      const under44LabControls = [];
      const svgs = [...labRoot.querySelectorAll('svg')];
      let visibleSvgCount = 0;
      let visibleTextCount = 0;
      let minRenderedFontPx = null;

      for (const svg of svgs) {
        const nodes = [svg, ...svg.querySelectorAll('*')];
        for (const node of nodes) {
          for (const attr of svgAttrNames) {
            const val = node.getAttribute(attr);
            if (val && /\\b(?:NaN|Infinity)\\b/i.test(val)) {
              nanSvgAttrs.push({
                el: describeEl(node),
                attr,
                val: val.slice(0, 48),
              });
            }
          }
        }

        if (!isVisible(svg)) continue;
        visibleSvgCount += 1;

        const texts = [...svg.querySelectorAll('text')]
          .filter((t) => isVisible(t) && (t.textContent || '').trim().length > 0);
        const textBoxes = [];
        for (const textEl of texts) {
          visibleTextCount += 1;
          const rawText = (textEl.textContent || '').replace(/\\s+/g, ' ').trim();
          const r = textEl.getBoundingClientRect();
          const st = getComputedStyle(textEl);
          const cssFontPx = Number.parseFloat(st.fontSize) || 0;
          let scaleY = 1;
          if (typeof textEl.getScreenCTM === 'function') {
            const ctm = textEl.getScreenCTM();
            if (ctm) {
              const sy = Math.hypot(ctm.b, ctm.d);
              if (Number.isFinite(sy) && sy > 0.01) scaleY = sy;
            }
          }
          const renderedFontPx = Math.round(cssFontPx * scaleY * 10) / 10;
          const rectH = Math.round(r.height * 10) / 10;
          if (renderedFontPx > 0 && (minRenderedFontPx === null || renderedFontPx < minRenderedFontPx)) {
            minRenderedFontPx = renderedFontPx;
          }
          if (renderedFontPx < 11.45 || rectH < 9.95) {
            tinySvgTexts.push({
              text: rawText.slice(0, 32),
              renderedFontPx,
              rectH,
              svg: describeEl(svg),
            });
          }
          if (rawText.includes('...') || rawText.includes('…')) {
            ellipsisSvgTexts.push({
              text: rawText.slice(0, 36),
              svg: describeEl(svg),
            });
          }
          textBoxes.push({ text: rawText.slice(0, 28), r });
        }

        for (let i = 0; i < textBoxes.length; i += 1) {
          const a = textBoxes[i].r;
          for (let j = i + 1; j < textBoxes.length; j += 1) {
            const b = textBoxes[j].r;
            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            if (ix > 1.5 && iy > 1.5) {
              overlappingSvgTexts.push({
                a: textBoxes[i].text,
                b: textBoxes[j].text,
                overlapPx: (Math.round(ix * 10) / 10) + 'x' + (Math.round(iy * 10) / 10),
                svg: describeEl(svg),
              });
            }
          }
        }

        // BT-114: On SCA Control Chart, verify no plotted <circle>/<polygon>/<path> data marker
        // center sits inside any visible <svg> text bounding box (e.g., painting over "SCA IDEAL")
        if (route === 'lab-loaded-control') {
          const pointGroups = [...svg.querySelectorAll('[data-lab-point]')].filter(isVisible);
          for (const ptGroup of pointGroups) {
            const ptLabel = (ptGroup.getAttribute('aria-label') || ptGroup.getAttribute('data-lab-point') || 'point').slice(0, 32);
            const shapes = [...ptGroup.querySelectorAll('circle, polygon, path')];
            for (const shape of shapes) {
              const fillAttr = (shape.getAttribute('fill') || '').trim().toLowerCase();
              if (fillAttr === 'none' || fillAttr === 'transparent') continue;
              const shapeStyle = getComputedStyle(shape);
              const compFill = (shapeStyle.fill || '').trim().toLowerCase();
              if (!compFill || compFill === 'none' || compFill === 'transparent' || compFill === 'rgba(0, 0, 0, 0)') {
                continue;
              }
              const mr = shape.getBoundingClientRect();
              if (mr.width < 1 || mr.height < 1) continue;
              const cx = mr.left + mr.width / 2;
              const cy = mr.top + mr.height / 2;
              for (const tb of textBoxes) {
                if (cx >= tb.r.left && cx <= tb.r.right && cy >= tb.r.top && cy <= tb.r.bottom) {
                  markerTextCollisions.push({
                    marker: ptLabel,
                    text: tb.text,
                    svg: describeEl(svg),
                  });
                }
              }
            }
          }
        }

        // BT-122: On Tool 03 Gooseneck Flow Pacer at high flow (e.g. 10.0 g/s "TURBULENT STREAM"),
        // verify the live speedometer needle (<line> / <circle>) never overlaps any visible SVG label!
        if (route === 'lab-tools-pacer' && svg.closest('[data-t3-svg]')) {
          const needleShapes = [...svg.querySelectorAll('line, circle')].filter(isVisible);
          for (const shape of needleShapes) {
            const sr = shape.getBoundingClientRect();
            if (sr.width < 1 && sr.height < 1) continue;
            const padX = sr.width < 4 ? 2 : 0;
            const padY = sr.height < 4 ? 2 : 0;
            const left = sr.left - padX;
            const right = sr.right + padX;
            const top = sr.top - padY;
            const bottom = sr.bottom + padY;
            for (const tb of textBoxes) {
              const ix = Math.max(0, Math.min(right, tb.r.right) - Math.max(left, tb.r.left));
              const iy = Math.max(0, Math.min(bottom, tb.r.bottom) - Math.max(top, tb.r.top));
              if (ix > 1.5 && iy > 1.5) {
                markerTextCollisions.push({
                  marker: 'pacer-' + shape.tagName.toLowerCase(),
                  text: tb.text,
                  svg: describeEl(svg),
                });
              }
            }
          }
        }
      }

      const labInteractive = [...labRoot.querySelectorAll(interactiveSelector)]
        .filter((el) => !(el instanceof SVGElement) && isVisible(el));
      for (const el of labInteractive) {
        const r = el.getBoundingClientRect();
        const w = Math.round(r.width * 10) / 10;
        const h = Math.round(r.height * 10) / 10;
        if (h < 43.5 || w < 43.5) {
          under44LabControls.push({ el: describeEl(el), w, h });
        }
      }

      // Sprint 10: Check visible #/lab DOM text for any raw "NaN" or "Infinity" output
      for (const node of labRoot.querySelectorAll('span, p, div, strong, b, td, th, dd, dt, h1, h2, h3, h4, output, button')) {
        if (node.children.length > 0 || !isVisible(node)) continue;
        const txt = (node.textContent || '').replace(/\\s+/g, ' ').trim();
        if (txt && /\\b(?:NaN|Infinity)\\b/.test(txt)) {
          nanDomTexts.push({ el: describeEl(node), text: txt.slice(0, 40) });
        }
      }

      labSvgAudit = {
        hasLabScreen: Boolean(document.querySelector('[data-screen="lab"]')),
        svgCount: svgs.length,
        visibleSvgCount,
        visibleTextCount,
        minRenderedFontPx,
        nanSvgAttrs: nanSvgAttrs.slice(0, 12),
        tinySvgTexts: tinySvgTexts.slice(0, 12),
        ellipsisSvgTexts: ellipsisSvgTexts.slice(0, 12),
        overlappingSvgTexts: overlappingSvgTexts.slice(0, 12),
        markerTextCollisions: markerTextCollisions.slice(0, 12),
        nanDomTexts: nanDomTexts.slice(0, 12),
        under44LabControls: under44LabControls.slice(0, 12),
      };
    }

    // Stage 3D geometry audit on #/home, #/brew, and #/brew-xbloom
    let stage = null;
    if (route === 'home' || route === 'brew' || route === 'brew-xbloom') {
      const host = document.querySelector(
        route === 'home' ? '.bt-home-stage__canvas' : '.bt-stage-canvas-host',
      );
      const frame = document.querySelector(route === 'home' ? '.bt-home-stage' : '.bt-stage-frame');
      const canvas = host ? host.querySelector('canvas') : null;
      const fallback = host ? host.querySelector('[data-stage-svg-fallback]') : null;
      const frameRect = frame ? frame.getBoundingClientRect() : null;
      const hostRect = host ? host.getBoundingClientRect() : null;
      const canvasRect = canvas ? canvas.getBoundingClientRect() : null;
      stage = {
        hasHost: Boolean(host),
        hasCanvas: Boolean(canvas),
        fallbackShown: Boolean(fallback),
        status: host?.dataset?.stageStatus ?? null,
        backend: host?.dataset?.stageBackend ?? null,
        error: host?.dataset?.stageError ?? null,
        frameW: frameRect ? Math.round(frameRect.width) : 0,
        frameH: frameRect ? Math.round(frameRect.height) : 0,
        hostW: hostRect ? Math.round(hostRect.width) : 0,
        hostH: hostRect ? Math.round(hostRect.height) : 0,
        canvasW: canvasRect ? Math.round(canvasRect.width) : 0,
        canvasH: canvasRect ? Math.round(canvasRect.height) : 0,
        canvasBufW: canvas ? canvas.width : 0,
        canvasBufH: canvas ? canvas.height : 0,
        viewportHeightPct: canvasRect ? Math.round((canvasRect.height / vh) * 100) : 0,
      };
    }

    // BT-125: Zero-ghost SPA route visibility check — strictly 1 [data-screen] visible & 0 Home intent buttons leaking behind sub-screens
    const visibleScreens = [...document.querySelectorAll('[data-screen]')]
      .filter((el) => !el.hasAttribute('hidden') && getComputedStyle(el).display !== 'none')
      .map((el) => el.getAttribute('data-screen') || 'unknown');
    const homeGhostBtns =
      route === 'home' || route === 'home-loaded'
        ? []
        : [...document.querySelectorAll('[data-screen="home"] .bt-intent-btn')]
            .filter(isVisible)
            .map(describeEl);

    return {
      route,
      viewport: { vw, vh },
      scrollHeight: Math.round(scrollHeight),
      horizontalOverflowPx,
      homeScrollOverflowPx: route === 'home' ? Math.max(0, Math.round(scrollHeight - vh)) : 0,
      visibleScreens,
      homeGhostBtns,
      nativeSelects,
      nativeCheckboxes,
      interactiveCount: interactiveEls.length,
      under24,
      under44Count: under44.length,
      under44Sample: under44.slice(0, 8),
      clippedRight,
      collapsedButtons,
      hudOverlaps,
      cueScrollbars,
      clippedTexts,
      duplicateBrewSize,
      nestedCards,
      nestedButtons,
      lowContrastViolations,
      tinyFontViolations,
      brewHudBottomOverlays,
      shopDoubleRating,
      cuppingReadout,
      labSvgAudit,
      stage,
    };
  })()`;
}

async function ensureServerReachable(url) {
  try {
    const res = await fetch(url);
    if (res.status !== 200) {
      throw new Error(`Expected HTTP 200 from ${url}, got ${res.status}`);
    }
  } catch (err) {
    throw new Error(
      `Preview server unreachable at ${url}. Start it first (e.g. \`npm run dev\` or \`npm run preview\`). Cause: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function main() {
  await ensureServerReachable(BASE_URL);
  const browserPath = findBrowserBinary();
  if (!browserPath) {
    throw new Error(
      "No Chromium/Edge binary found. Set CHROME_PATH or EDGE_PATH to run viewport geometry audits.",
    );
  }

  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), "bt-geom-audit-"));
  let child = null;

  const consoleErrors = [];
  const pageExceptions = [];
  const results = [];
  const hardFailures = [];
  const flagshipFindings = [];

  try {
    const launched = await launchHeadlessBrowser(browserPath, tempProfile);
    child = launched.child;
    const port = launched.port;

    for (const vp of VIEWPORTS) {
      const vpStarted = Date.now();
      const target = await openFreshPageTarget(port);
      let cdp = null;
      try {
        cdp = await createCdpClient(target.webSocketDebuggerUrl);
        await cdp.send("Page.enable");
        await cdp.send("Runtime.enable");

        cdp.on("Runtime.consoleAPICalled", (params) => {
          if (params.type === "error") {
            const text = (params.args ?? [])
              .map((a) => a.value ?? a.description ?? "")
              .join(" ")
              .trim();
            consoleErrors.push(`[${vp.name}] ${text || "console.error"}`);
          }
        });
        cdp.on("Runtime.exceptionThrown", (params) => {
          const text =
            params.exceptionDetails?.exception?.description ||
            params.exceptionDetails?.text ||
            "exception";
          pageExceptions.push(`[${vp.name}] ${text}`);
        });

        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
          mobile: vp.mobile,
        });

        if (!JSON_MODE) {
          process.stdout.write(
            `[verify:geometry] Auditing ${vp.name} (${vp.width}x${vp.height}) across ${ROUTES.length} routes...`,
          );
        }

        await cdp.send("Page.navigate", { url: `${BASE_URL}#/home` });
        // Wait for app hydration (__BEANTELLIGENCE_READY__) before probing route #1 so cold bundles never race
        const readyDeadline = Date.now() + (SOFTWARE_GL ? 7000 : 5000);
        while (Date.now() < readyDeadline) {
          const bootRes = await cdp.send(
            "Runtime.evaluate",
            {
              expression: "Boolean(window.__BEANTELLIGENCE_READY__ && document.querySelector('[data-screen=\"home\"]'))",
              returnByValue: true,
            },
            10000,
          );
          if (bootRes?.result?.value === true) break;
          await sleep(120);
        }
        await sleep(SOFTWARE_GL ? 700 : 350);

        for (const route of ROUTES) {
          try {
            if (route !== "home") {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `window.location.hash = ${JSON.stringify(`#/${route}`)};`,
                },
                18000,
              );
            }

            let data = null;
            if (route === "home" || route === "brew") {
              const deadline = Date.now() + (SOFTWARE_GL ? 4500 : 3000);
              await sleep(SOFTWARE_GL ? 320 : 220);
              while (Date.now() < deadline) {
                const evalRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: buildGeometryProbeExpression(route),
                    returnByValue: true,
                  },
                  18000,
                );
                data = evalRes?.result?.value ?? null;
                const st = data?.stage?.status;
                if (st === "ready" || st === "fallback") break;
                await sleep(200);
              }
            } else {
              await sleep(160);
              const evalRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: buildGeometryProbeExpression(route),
                  returnByValue: true,
                },
                18000,
              );
              data = evalRes?.result?.value ?? null;
            }
            if (!data) {
              hardFailures.push(`[${vp.name} #/${route}] Geometry probe returned empty result.`);
              continue;
            }
            results.push({ vp: vp.name, ...data });

            const tag = `${vp.name} (${vp.width}x${vp.height}) #/${route}`;
            if (Array.isArray(data.visibleScreens) && data.visibleScreens.length !== 1) {
              hardFailures.push(
                `[${tag}] BT-125 SPA route ghosting: expected strictly 1 visible [data-screen], found ${data.visibleScreens.length} (${data.visibleScreens.join(", ") || "none"})`,
              );
            }
            if (data.homeGhostBtns?.length > 0) {
              hardFailures.push(
                `[${tag}] BT-125 Home intent button(s) visible behind #/${route}: ${data.homeGhostBtns.join(", ")}`,
              );
            }
            if (data.horizontalOverflowPx > 1) {
              hardFailures.push(`[${tag}] Horizontal overflow: +${data.horizontalOverflowPx}px`);
            }
            if (route === "home" && data.homeScrollOverflowPx > 2) {
              hardFailures.push(`[${tag}] Front Door vertical scroll overflow: +${data.homeScrollOverflowPx}px`);
            }
            if (route === "gear" && vp.name === "laptop-1280" && data.scrollHeight > 2200) {
              hardFailures.push(
                `[${tag}] Vertical scroll-bloat regression on desktop #/gear: scrollHeight=${data.scrollHeight}px (> 2200px cap)`,
              );
            }
            if (route === "gear" && vp.name === "mobile-390" && data.scrollHeight > 2600) {
              hardFailures.push(
                `[${tag}] Vertical scroll-bloat regression on mobile #/gear: scrollHeight=${data.scrollHeight}px (> 2600px cap)`,
              );
            }
            if (data.nativeSelects.length > 0) {
              hardFailures.push(`[${tag}] BT-078 native <select> in DOM: ${data.nativeSelects.join(", ")}`);
            }
            if (data.nativeCheckboxes.length > 0) {
              hardFailures.push(`[${tag}] BT-078 naked checkbox in DOM: ${data.nativeCheckboxes.join(", ")}`);
            }
            if (data.under24.length > 0) {
              hardFailures.push(
                `[${tag}] WCAG 2.2 AA (<24px) touch target(s): ${data.under24.map((t) => `${t.el}(${t.w}x${t.h})`).join(", ")}`,
              );
            }
            if (data.clippedRight.length > 0) {
              hardFailures.push(
                `[${tag}] Clipped off right edge: ${data.clippedRight.map((t) => `${t.el}(r=${t.right}>${t.vw})`).join(", ")}`,
              );
            }
            if (data.collapsedButtons?.length > 0) {
              hardFailures.push(
                `[${tag}] 0px-collapsed primary button(s): ${data.collapsedButtons.map((b) => `${b.el}(${b.w}x${b.h})`).join(", ")}`,
              );
            }
            if (data.hudOverlaps.length > 0) {
              hardFailures.push(
                `[${tag}] Overlapping controls: ${data.hudOverlaps.map((o) => `${o.group}:${o.a}<->${o.b}(${o.overlapPx})`).join(", ")}`,
              );
            }
            if (data.cueScrollbars?.length > 0) {
              const cueMsg = `[${tag}] .bt-timer-cue inner vertical scrollbar detected: ${data.cueScrollbars.map((c) => `${c.el}(scrollH=${c.scrollHeight}>clientH=${c.clientHeight},+${c.overflowY}px)`).join(", ")}`;
              if (vp.name === "mobile-360" || vp.name === "mobile-390") {
                hardFailures.push(cueMsg);
              } else {
                flagshipFindings.push(cueMsg);
              }
            }
            if (data.clippedTexts?.length > 0) {
              const clipMsg = `[${tag}] Horizontal text clipping/truncation: ${data.clippedTexts.map((t) => `${t.el}(scrollW=${t.scrollWidth}>clientW=${t.clientWidth},+${t.overflowX}px)`).join(", ")}`;
              if (vp.name === "mobile-360") {
                hardFailures.push(clipMsg);
              } else {
                flagshipFindings.push(clipMsg);
              }
            }
            if (data.duplicateBrewSize) {
              hardFailures.push(
                `[${tag}] Duplicate visible Brew Size controls on #/gear: labels=${data.duplicateBrewSize.labelCount} (${data.duplicateBrewSize.labels.join(", ")}), sliders=${data.duplicateBrewSize.sliderCount} (${data.duplicateBrewSize.sliders.join(", ")})`,
              );
            }
            if (data.nestedCards?.length > 0) {
              hardFailures.push(
                `[${tag}] Nested card-in-card (.kp-panel .kp-panel) violation: ${data.nestedCards.join(", ")}`,
              );
            }
            if (data.nestedButtons?.length > 0) {
              hardFailures.push(
                `[${tag}] Nested <button> inside <button> violation: ${data.nestedButtons.join(", ")}`,
              );
            }
            if (data.lowContrastViolations?.length > 0) {
              hardFailures.push(
                `[${tag}] WCAG contrast collision (<3.0:1): ${data.lowContrastViolations.slice(0, 8).map((c) => `${c.el}(${c.ratio}:1 ${c.fg} on ${c.bg})`).join(", ")}`,
              );
            }
            if (data.tinyFontViolations?.length > 0) {
              hardFailures.push(
                `[${tag}] Microscopic font (<11px): ${data.tinyFontViolations.slice(0, 8).map((f) => `${f.el}(${f.fontSizePx}px)`).join(", ")}`,
              );
            }
            if (data.brewHudBottomOverlays?.length > 0) {
              hardFailures.push(
                `[${tag}] BT-098 bottom-docked .bt-stage-hud overlay over 3D scale/Beanjamin: ${data.brewHudBottomOverlays.map((o) => `${o.el}(top=${o.top}>${o.cutoffY})`).join(", ")}`,
              );
            }
            if (data.shopDoubleRating) {
              hardFailures.push(
                `[${tag}] BT-099/BT-100 duplicate drink rating controls on #/shop: overall=${data.shopDoubleRating.overallCount} AND stars=${data.shopDoubleRating.starCount}`,
              );
            }
            if (data.labSvgAudit) {
              const lab = data.labSvgAudit;
              if (lab.nanSvgAttrs.length > 0) {
                hardFailures.push(
                  `[${tag}] Sprint 9 SVG NaN/Infinity attribute(s): ${lab.nanSvgAttrs.map((a) => `${a.el}@${a.attr}="${a.val}"`).join(", ")}`,
                );
              }
              if (lab.ellipsisSvgTexts.length > 0) {
                hardFailures.push(
                  `[${tag}] Sprint 9 SVG text ellipsis truncation: ${lab.ellipsisSvgTexts.map((t) => `"${t.text}"`).join(", ")}`,
                );
              }
              if (lab.under44LabControls.length > 0) {
                hardFailures.push(
                  `[${tag}] Sprint 9 #/lab interactive filter/tab trigger(s) < 44px: ${lab.under44LabControls.map((c) => `${c.el}(${c.w}x${c.h})`).join(", ")}`,
                );
              }
              if (vp.name === "mobile-390" || vp.name === "laptop-1280") {
                if (lab.tinySvgTexts.length > 0) {
                  hardFailures.push(
                    `[${tag}] Sprint 9 SVG text below 11.5px / 10px height floor: ${lab.tinySvgTexts.map((t) => `"${t.text}"(${t.renderedFontPx}px,h=${t.rectH}px)`).join(", ")}`,
                  );
                }
                if (lab.overlappingSvgTexts.length > 0) {
                  hardFailures.push(
                    `[${tag}] Sprint 9 overlapping sibling <svg> text labels: ${lab.overlappingSvgTexts.map((o) => `"${o.a}"<->"${o.b}"(${o.overlapPx})`).join(", ")}`,
                  );
                }
              } else {
                if (lab.tinySvgTexts.length > 0) {
                  flagshipFindings.push(
                    `[${tag}] Sprint 9 SVG text advisory (<11.5px/10px): ${lab.tinySvgTexts.slice(0, 4).map((t) => `"${t.text}"(${t.renderedFontPx}px,h=${t.rectH}px)`).join(", ")}`,
                  );
                }
                if (lab.overlappingSvgTexts.length > 0) {
                  flagshipFindings.push(
                    `[${tag}] Sprint 9 SVG text overlap advisory: ${lab.overlappingSvgTexts.slice(0, 4).map((o) => `"${o.a}"<->"${o.b}"(${o.overlapPx})`).join(", ")}`,
                  );
                }
              }
            }
            if (route === "cupping" && vp.name === "mobile-390") {
              if (!data.cuppingReadout?.visible || !data.cuppingReadout?.padReadoutVisible) {
                hardFailures.push(
                  `[${tag}] BT-099/BT-134 Quick Taste primary CTA (${data.cuppingReadout?.targetId ?? "missing"}) or .bt-taste-pad__readout missing/hidden`,
                );
              } else if (data.cuppingReadout.readoutBottom > data.cuppingReadout.navTop + 2) {
                hardFailures.push(
                  `[${tag}] BT-099/BT-134 Quick Taste primary CTA (${data.cuppingReadout.targetId}) sits behind/below .bt-nav at scrollY=0 (bottom=${data.cuppingReadout.readoutBottom}px > navTop=${data.cuppingReadout.navTop}px, +${data.cuppingReadout.overflowBelowNavPx}px)`,
                );
              }
            }
            if (data.under44Count > 0) {
              const msg = `[${tag}] ${data.under44Count} control(s) < 44px Apple HIG target (sample: ${data.under44Sample.map((t) => `${t.el}(${t.w}x${t.h})`).join(", ")})`;
              if (STRICT_44PX) hardFailures.push(msg);
              else flagshipFindings.push(msg);
            }
            if (data.stage) {
              if (!data.stage.hasCanvas || data.stage.fallbackShown) {
                hardFailures.push(
                  `[${tag}] 3D stage missing WebGL canvas or showing SVG fallback (status=${data.stage.status}, backend=${data.stage.backend}, error=${data.stage.error ?? "none"})`,
                );
              } else {
                const minStageH = vp.height < 450 ? 180 : route === "home" ? 200 : 240;
                if (data.stage.canvasH < minStageH) {
                  flagshipFindings.push(
                    `[${tag}] BT-080 cramped 3D stage canvas height: ${data.stage.canvasH}px (${data.stage.viewportHeightPct}% vh; target >= ${minStageH}px)`,
                  );
                  if (data.stage.canvasH < 170 && vp.height >= 600) {
                    hardFailures.push(`[${tag}] Severely cramped 3D canvas height: ${data.stage.canvasH}px`);
                  }
                }
                // BT-153: Cold-load zero-resize canvas-to-host aspect & pixel buffer parity check
                if (data.stage.hostW > 24 && data.stage.hostH > 24 && data.stage.canvasBufW > 0 && data.stage.canvasBufH > 0) {
                  const hostAspect = data.stage.hostW / data.stage.hostH;
                  const bufAspect = data.stage.canvasBufW / data.stage.canvasBufH;
                  const aspectDiff = Math.abs(bufAspect - hostAspect);
                  const cssDiffW = Math.abs(data.stage.canvasW - data.stage.hostW);
                  const cssDiffH = Math.abs(data.stage.canvasH - data.stage.hostH);
                  if (cssDiffW > 3 || cssDiffH > 3 || aspectDiff > 0.1) {
                    hardFailures.push(
                      `[${tag}] BT-153 Cold-load 3D canvas aspect/size mismatch before window.resize (host=${data.stage.hostW}x${data.stage.hostH}, css=${data.stage.canvasW}x${data.stage.canvasH}, buf=${data.stage.canvasBufW}x${data.stage.canvasBufH}, aspectDiff=${aspectDiff.toFixed(3)})`,
                    );
                  }
                }
              }

              // BT-108: On mobile-390 (390x844) #/home, enforce balanced hero stage height (180..320px)
              // and tight vertical rhythm between .bt-home-stage.bottom and .bt-home-greeting.top (<= 40px)
              if (vp.name === "mobile-390" && route === "home") {
                const homeRhythmRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const stage = document.querySelector('[data-screen="home"] .bt-home-stage');
                      const greeting = document.querySelector('[data-screen="home"] .bt-home-greeting');
                      const sr = stage ? stage.getBoundingClientRect() : null;
                      const gr = greeting ? greeting.getBoundingClientRect() : null;
                      return {
                        stageH: sr ? Math.round(sr.height) : null,
                        stageBottom: sr ? Math.round(sr.bottom) : null,
                        greetingTop: gr ? Math.round(gr.top) : null,
                        gapPx: sr && gr ? Math.round(gr.top - sr.bottom) : null,
                      };
                    })()`,
                    returnByValue: true,
                  },
                  18000,
                );
                const hr = homeRhythmRes?.result?.value;
                if (hr) {
                  results.push({ vp: vp.name, route: "home-rhythm", homeRhythm: hr });
                  if (hr.stageH === null || hr.gapPx === null) {
                    hardFailures.push(`[${tag}] BT-108 Missing .bt-home-stage or .bt-home-greeting on #/home.`);
                  } else {
                    if (hr.stageH < 180 || hr.stageH > 320) {
                      hardFailures.push(
                        `[${tag}] BT-108 .bt-home-stage height out of 180..320px budget: ${hr.stageH}px`,
                      );
                    }
                    if (hr.gapPx > 40) {
                      hardFailures.push(
                        `[${tag}] BT-108 Empty cream desert between .bt-home-stage.bottom (${hr.stageBottom}px) and .bt-home-greeting.top (${hr.greetingTop}px): gap=${hr.gapPx}px > 40px`,
                      );
                    }
                  }
                }
              }
            }

            // BT-098: On #/brew, clicking [data-cam-preset="scale"] must NEVER pop a giant duplicate weight card over the 3D OLED scale
            if (route === "brew") {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const btn = document.querySelector('[data-cam-preset="scale"]');
                    if (btn instanceof HTMLElement) btn.click();
                  })()`,
                },
                18000,
              );
              await sleep(160);
              const scaleRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const hasHiddenAnc = (el) => {
                      let cur = el;
                      while (cur && cur.nodeType === 1) {
                        if (cur.hasAttribute('hidden') || cur.classList?.contains('kp-hidden')) return true;
                        const s = getComputedStyle(cur);
                        if (s.display === 'none' || s.visibility === 'hidden' || Number.parseFloat(s.opacity) === 0) return true;
                        cur = cur.parentElement;
                      }
                      return false;
                    };
                    const jumbo = [...document.querySelectorAll('[data-scale-jumbo-card], .bt-scale-jumbo')]
                      .filter((el) => el.isConnected && !hasHiddenAnc(el) && el.getBoundingClientRect().height > 1)
                      .map((el) => el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\\s+/).join('.'));
                    const restoreBtn =
                      document.querySelector('[data-cam-preset="auto"]') ||
                      document.querySelector('[data-cam-preset="bar"]');
                    if (restoreBtn instanceof HTMLElement) restoreBtn.click();
                    return { jumboVisible: jumbo };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const jumboVisible = scaleRes?.result?.value?.jumboVisible ?? [];
              if (jumboVisible.length > 0) {
                hardFailures.push(
                  `[${tag}] BT-098 Scale preset showed giant duplicate weight card over 3D OLED scale: ${jumboVisible.join(", ")}`,
                );
              }

              // S7-M4-PLATFORM-HUD-ELLIPSIS-AND-CLOSEUP-LABEL-TRIPWIRE: On narrow mobile-360 #/brew with active
              // running timer on a pour step, verify .bt-hud-tag / .bt-coach-pill & child spans never clip/ellipsis!
              if (vp.name === "mobile-360") {
                await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const startBtn = document.querySelector('[data-screen="brew"] [data-timer-toggle]');
                      if (startBtn instanceof HTMLElement) startBtn.click();
                      const nextBtn = document.querySelector('[data-screen="brew"] [data-timer-next]');
                      if (nextBtn instanceof HTMLElement) nextBtn.click();
                    })()`,
                  },
                  18000,
                );
                await sleep(160);
                const hudClipRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const hasHiddenAnc = (el) => {
                        let cur = el;
                        while (cur && cur.nodeType === 1) {
                          if (cur.hasAttribute('hidden') || cur.classList?.contains('kp-hidden')) return true;
                          const s = getComputedStyle(cur);
                          if (s.display === 'none' || s.visibility === 'hidden') return true;
                          cur = cur.parentElement;
                        }
                        return false;
                      };
                      const clipped = [];
                      const sel = '.bt-hud-tag, .bt-hud-tag span, .bt-coach-pill, .bt-coach-pill__title, [data-coach-title]';
                      for (const el of document.querySelectorAll(sel)) {
                        if (!el.isConnected || hasHiddenAnc(el)) continue;
                        const r = el.getBoundingClientRect();
                        if (r.width <= 1 || r.height <= 1) continue;
                        const diff = Math.round(el.scrollWidth - el.clientWidth);
                        if (diff > 1) {
                          clipped.push({
                            el: el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\\s+/).join('.'),
                            text: (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 48),
                            scrollW: Math.round(el.scrollWidth),
                            clientW: Math.round(el.clientWidth),
                            diff,
                          });
                        }
                      }
                      const resetBtn = document.querySelector('[data-screen="brew"] [data-timer-reset]');
                      if (resetBtn instanceof HTMLElement) resetBtn.click();
                      return { clipped };
                    })()`,
                    returnByValue: true,
                  },
                  18000,
                );
                const hudClipped = hudClipRes?.result?.value?.clipped ?? [];
                if (hudClipped.length > 0) {
                  hardFailures.push(
                    `[${tag} active pour] HUD tag/coach plaque horizontal truncation: ${hudClipped.map((c) => `${c.el}("${c.text}", scrollW=${c.scrollW}>clientW=${c.clientW})`).join(", ")}`,
                  );
                }
              }
            }

            // BT-100: On #/shop, clicking [data-shop-temp="Iced"] MUST immediately reveal [data-shop-ice] without opening bottom extras drawer
            if (route === "shop") {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const btn = document.querySelector('[data-screen="shop"] [data-shop-temp="Iced"]');
                    if (btn instanceof HTMLElement) btn.click();
                  })()`,
                },
                18000,
              );
              await sleep(140);
              const iceRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const hasHiddenAnc = (el) => {
                      let cur = el;
                      while (cur && cur.nodeType === 1) {
                        if (cur.hasAttribute('hidden') || cur.classList?.contains('kp-hidden')) return true;
                        const s = getComputedStyle(cur);
                        if (s.display === 'none' || s.visibility === 'hidden' || Number.parseFloat(s.opacity) === 0) return true;
                        cur = cur.parentElement;
                      }
                      return false;
                    };
                    const visibleIce = [...document.querySelectorAll('[data-screen="shop"] [data-shop-ice]')]
                      .filter((el) => el.isConnected && !hasHiddenAnc(el) && el.getBoundingClientRect().height > 1 && el.getBoundingClientRect().width > 1)
                      .map((el) => (el.textContent || '').trim());
                    const hotBtn = document.querySelector('[data-screen="shop"] [data-shop-temp="Hot"]');
                    if (hotBtn instanceof HTMLElement) hotBtn.click();
                    return { visibleIceCount: visibleIce.length, visibleIce };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const iceInfo = iceRes?.result?.value;
              if (!iceInfo || iceInfo.visibleIceCount === 0) {
                hardFailures.push(
                  `[${tag}] BT-100 Clicking [data-shop-temp="Iced"] did NOT make [data-shop-ice] immediately visible without opening extras drawer (visibleIceCount=0)`,
                );
              }
            }

            // BT-111: On mobile-360 & mobile-390 #/entry (Enter Manually), populate weight + price badge
            // and hard-assert #bt-bag-roaster rendered width >= 180px so flex siblings never crush it to "ROA"
            if (route === "entry" && (vp.name === "mobile-360" || vp.name === "mobile-390")) {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const manualTab = document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]');
                    if (manualTab instanceof HTMLElement) manualTab.click();
                    const weightEl = document.querySelector('#bt-bag-weight');
                    const priceEl = document.querySelector('#bt-bag-price');
                    if (weightEl instanceof HTMLInputElement) {
                      weightEl.value = '340';
                      weightEl.dispatchEvent(new Event('input', { bubbles: true }));
                      weightEl.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    if (priceEl instanceof HTMLInputElement) {
                      priceEl.value = '24.00';
                      priceEl.dispatchEvent(new Event('input', { bubbles: true }));
                      priceEl.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                  })()`,
                },
                18000,
              );
              await sleep(160);
              const roasterRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const roasterEl = document.querySelector('#bt-bag-roaster');
                    const badgeEl = document.querySelector('[data-preview-spec-badge="1"]');
                    const rr = roasterEl ? roasterEl.getBoundingClientRect() : null;
                    const badgeText = badgeEl ? (badgeEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';
                    const clearBtn = document.querySelector('[data-screen="entry"] [data-entry-clear-all="1"]');
                    if (clearBtn instanceof HTMLElement) clearBtn.click();
                    const aiTab = document.querySelector('[data-screen="entry"] [data-entry-tab="ai"]');
                    if (aiTab instanceof HTMLElement) aiTab.click();
                    return {
                      roasterW: rr ? Math.round(rr.width) : null,
                      roasterH: rr ? Math.round(rr.height) : null,
                      badgeText,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const ri = roasterRes?.result?.value;
              if (ri) {
                results.push({ vp: vp.name, route: "entry-roaster-width", roasterWidth: ri });
                if (ri.roasterW === null || ri.roasterW < 180) {
                  hardFailures.push(
                    `[${tag}] BT-111 #bt-bag-roaster crushed below 180px with populated badge "${ri.badgeText}" (width=${ri.roasterW ?? "missing"}px, height=${ri.roasterH ?? "missing"}px)`,
                  );
                }
              }

              // BT-171: On mobile-360 & mobile-390 #/entry, .bt-entry-util-strip (Saved / AI Paste / xBloom / Fresh)
              // MUST have ZERO pairwise button overlaps!
              const utilOverlapRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const strip = document.querySelector('[data-screen="entry"] .bt-entry-util-strip');
                    if (!strip) return { found: false, overlaps: [] };
                    const btns = [...strip.querySelectorAll('button')].filter((b) => {
                      const r = b.getBoundingClientRect();
                      return r.width > 1 && r.height > 1 && getComputedStyle(b).display !== 'none' && !b.closest('.kp-hidden');
                    });
                    const overlaps = [];
                    for (let i = 0; i < btns.length; i += 1) {
                      for (let j = i + 1; j < btns.length; j += 1) {
                        const a = btns[i].getBoundingClientRect();
                        const b = btns[j].getBoundingClientRect();
                        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
                        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
                        if (ix > 1.5 && iy > 1.5) {
                          overlaps.push(
                            (btns[i].textContent || '').trim() + '<->' + (btns[j].textContent || '').trim() + '(' + Math.round(ix) + 'x' + Math.round(iy) + ')',
                          );
                        }
                      }
                    }
                    return { found: true, btnCount: btns.length, overlaps };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const uo = utilOverlapRes?.result?.value;
              if (uo?.found && uo.overlaps.length > 0) {
                hardFailures.push(
                  `[${tag}] BT-171 .bt-entry-util-strip button overlap: ${uo.overlaps.join(", ")}`,
                );
              }
            }

            // BT-084: On mobile #/cupping, also switch to Full SCA / CVA & verify 0 <44px buttons (incl. Flavor Wheel!)
            if (route === "cupping" && (vp.name === "mobile-390" || vp.name === "mobile-360")) {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const btn = document.querySelector('[data-cup-mode="cva"]');
                    if (btn instanceof HTMLElement) btn.click();
                  })()`,
                },
                18000,
              );
              await sleep(220);
              const cvaRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: buildGeometryProbeExpression("cupping-cva"),
                  returnByValue: true,
                },
                18000,
              );
              const cvaData = cvaRes?.result?.value ?? null;
              if (cvaData) {
                results.push({ vp: vp.name, ...cvaData });
                const cvaTag = `${vp.name} (${vp.width}x${vp.height}) #/cupping [Full SCA / CVA]`;
                if (cvaData.horizontalOverflowPx > 1) {
                  hardFailures.push(`[${cvaTag}] Horizontal overflow: +${cvaData.horizontalOverflowPx}px`);
                }
                if (cvaData.under24.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] WCAG 2.2 AA (<24px) touch target(s): ${cvaData.under24.map((t) => `${t.el}(${t.w}x${t.h})`).join(", ")}`,
                  );
                }
                if (cvaData.clippedRight.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] Clipped off right edge: ${cvaData.clippedRight.map((t) => `${t.el}(r=${t.right}>${t.vw})`).join(", ")}`,
                  );
                }
                if (cvaData.under44Count > 0) {
                  hardFailures.push(
                    `[${cvaTag}] BT-084 Flavor Wheel / CVA control(s) < 44px: ${cvaData.under44Sample.map((t) => `${t.el}(${t.w}x${t.h})`).join(", ")}`,
                  );
                }
                if (cvaData.nestedCards?.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] Nested card-in-card (.kp-panel .kp-panel) violation: ${cvaData.nestedCards.join(", ")}`,
                  );
                }
                if (cvaData.nestedButtons?.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] Nested <button> inside <button> violation: ${cvaData.nestedButtons.join(", ")}`,
                  );
                }
                if (cvaData.lowContrastViolations?.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] WCAG contrast collision (<3.0:1): ${cvaData.lowContrastViolations.slice(0, 8).map((c) => `${c.el}(${c.ratio}:1 ${c.fg} on ${c.bg})`).join(", ")}`,
                  );
                }
                if (cvaData.tinyFontViolations?.length > 0) {
                  hardFailures.push(
                    `[${cvaTag}] Microscopic font (<11px): ${cvaData.tinyFontViolations.slice(0, 8).map((f) => `${f.el}(${f.fontSizePx}px)`).join(", ")}`,
                  );
                }
              }
            }
          } catch (stepErr) {
            throw new Error(
              `At [${vp.name} #/${route}]: ${stepErr instanceof Error ? stepErr.message : String(stepErr)}`,
            );
          }
        }

        // S7-M4-DRAWER-SCROLLLOCK-AUDIT + S7-M4-PLATFORM-STICKY-DECK-SCROLL-TRIPWIRE:
        // Seed multi-bean shelf (with fresh roast + dial-in override to stress tall .bt-hardware-deck)
        // strictly in ?qa=1 sessionStorage and verify #/home & #/gear (including scrollY=360 sticky deck)!
        if (vp.name === "mobile-390" || vp.name === "laptop-1280") {
          const freshRoastDate = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
          const seededSave = JSON.stringify({
            schema: "beantelligence-save-v6",
            version: 6,
            exportedAt: "2026-12-30T12:00:00.000Z",
            keys: {},
            extraKeys: {
              "beantelligence-session-v1": JSON.stringify({
                activeCoffeeId: "qa-seed-1",
                activeMethodId: "v60",
                dialInOverrides: {
                  "qa-seed-1": {
                    symptom: "sour",
                    grindDeltaUm: -45,
                    tempDeltaF: 2,
                    ratioDelta: 0.4,
                    timeDeltaS: 10,
                    appliedAt: "2026-12-30T12:00:00.000Z",
                  },
                },
              }),
              "beantelligence-unbrewed-shelf-v2": JSON.stringify([
                {
                  id: "qa-seed-1",
                  coffeeId: "qa-seed-1",
                  roaster: "La Cabra",
                  name: "Finca Hartmann Geisha",
                  origin: "Panama",
                  species: "arabica",
                  blend: false,
                  roastLevel: "light",
                  process: "washed",
                  decaf: false,
                  elevationClass: "very_high",
                  roastDate: freshRoastDate,
                  bagNotes: ["Jasmine", "Bergamot"],
                },
                {
                  id: "qa-seed-2",
                  coffeeId: "qa-seed-2",
                  roaster: "Onyx Coffee Lab",
                  name: "Monarch",
                  origin: "Colombia, Ethiopia",
                  species: "arabica",
                  blend: true,
                  roastLevel: "medium_dark",
                  process: "natural",
                  decaf: false,
                  elevationClass: "high",
                  bagNotes: ["Dark Chocolate", "Red Wine"],
                },
                {
                  id: "qa-seed-3",
                  coffeeId: "qa-seed-3",
                  roaster: "Sey Coffee",
                  name: "Elida Estate",
                  origin: "Panama",
                  species: "arabica",
                  blend: false,
                  roastLevel: "light",
                  process: "honey",
                  decaf: false,
                  elevationClass: "high",
                  bagNotes: ["White Peach", "Honey"],
                },
              ]),
            },
          });
          await cdp.send(
            "Runtime.evaluate",
            {
              expression: `sessionStorage.setItem('beantelligence:qa-sandbox:v6', ${JSON.stringify(seededSave)});`,
            },
            18000,
          );
          for (const loadedRoute of ["home", "gear"]) {
            await cdp.send("Page.navigate", { url: `${BASE_URL}#/${loadedRoute}` });
            if (loadedRoute === "home") {
              await cdp.send("Page.reload", { ignoreCache: true });
            }
            await sleep(SOFTWARE_GL ? 1100 : 700);
            const loadedRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: buildGeometryProbeExpression(`${loadedRoute}-loaded`),
                returnByValue: true,
              },
              18000,
            );
            const loadedData = loadedRes?.result?.value ?? null;
            if (loadedData) {
              results.push({ vp: vp.name, ...loadedData });
              const lTag = `${vp.name} (${vp.width}x${vp.height}) #/${loadedRoute} [Loaded 3-Bean Shelf]`;
              if (loadedData.horizontalOverflowPx > 1) {
                hardFailures.push(`[${lTag}] Horizontal overflow: +${loadedData.horizontalOverflowPx}px`);
              }
              if (loadedData.collapsedButtons?.length > 0) {
                hardFailures.push(
                  `[${lTag}] 0px-collapsed primary button(s): ${loadedData.collapsedButtons.map((b) => `${b.el}(${b.w}x${b.h})`).join(", ")}`,
                );
              }
              if (loadedData.nestedCards?.length > 0) {
                hardFailures.push(`[${lTag}] Nested card-in-card violation: ${loadedData.nestedCards.join(", ")}`);
              }
              if (loadedData.nestedButtons?.length > 0) {
                hardFailures.push(`[${lTag}] Nested button violation: ${loadedData.nestedButtons.join(", ")}`);
              }
              if (loadedData.lowContrastViolations?.length > 0) {
                hardFailures.push(
                  `[${lTag}] WCAG contrast collision (<3.0:1): ${loadedData.lowContrastViolations.slice(0, 5).map((c) => `${c.el}(${c.ratio}:1)`).join(", ")}`,
                );
              }
            }

            // S7-M4-PLATFORM-STICKY-DECK-SCROLL-TRIPWIRE: On laptop-1280 #/gear with populated shelf + warnings/dial-in,
            // scroll to y=360 and assert .bt-hardware-deck & .bt-rotary-dial never clip beneath .bt-topbar!
            if (vp.name === "laptop-1280" && loadedRoute === "gear") {
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.scrollTo(0, 360);" },
                18000,
              );
              await sleep(160);
              const stickyRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const topbar = document.querySelector('.bt-topbar');
                    const deck = document.querySelector('[data-screen="gear"] .bt-hardware-deck');
                    const dial = document.querySelector('[data-screen="gear"] .bt-rotary-dial');
                    const tb = topbar ? topbar.getBoundingClientRect() : null;
                    const dk = deck ? deck.getBoundingClientRect() : null;
                    const dl = dial ? dial.getBoundingClientRect() : null;
                    const actualScrollY = Math.round(window.scrollY || 0);
                    window.scrollTo(0, 0);
                    return {
                      actualScrollY,
                      topbarBottom: tb ? Math.round(tb.bottom) : null,
                      deckTop: dk ? Math.round(dk.top) : null,
                      deckHeight: dk ? Math.round(dk.height) : null,
                      dialTop: dl ? Math.round(dl.top) : null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const st = stickyRes?.result?.value;
              if (st) {
                results.push({ vp: vp.name, route: "gear-sticky-scroll", stickyDeck: st });
                if (
                  st.topbarBottom === null ||
                  st.deckTop === null ||
                  st.dialTop === null
                ) {
                  hardFailures.push(
                    `[${vp.name} #/gear @scrollY=360] Missing .bt-topbar / .bt-hardware-deck / .bt-rotary-dial element.`,
                  );
                } else {
                  if (st.deckTop < st.topbarBottom - 1) {
                    hardFailures.push(
                      `[${vp.name} #/gear @scrollY=${st.actualScrollY}] Sticky .bt-hardware-deck clipped under .bt-topbar (deckTop=${st.deckTop}px < topbarBottom=${st.topbarBottom}px, deckH=${st.deckHeight}px)`,
                    );
                  }
                  if (st.dialTop < st.topbarBottom - 1) {
                    hardFailures.push(
                      `[${vp.name} #/gear @scrollY=${st.actualScrollY}] Sticky .bt-rotary-dial clipped under .bt-topbar (dialTop=${st.dialTop}px < topbarBottom=${st.topbarBottom}px, deckH=${st.deckHeight}px)`,
                    );
                  }
                }
              }
            }
          }
          await cdp.send(
            "Runtime.evaluate",
            { expression: "window.location.hash = '#/entry';" },
            18000,
          );
          await sleep(160);
          // BT-148 / BT-149 / BT-150: With seeded 3-bean shelf still loaded in ?qa=1 sessionStorage,
          // verify #bt-entry-saved-picker autofills Edit Saved Coffee on Front of Bag, syncs #/entry?edit=<id>,
          // and survives Page.reload() cleanly!
          const bt148PickRes = await cdp.send(
            "Runtime.evaluate",
            {
              expression: `(() => {
                const trig = document.querySelector('#bt-entry-saved-picker');
                if (!(trig instanceof HTMLElement)) return { hasPicker: false };
                trig.scrollIntoView({ block: 'center', behavior: 'instant' });
                trig.click();
                const panel = document.querySelector('[data-tsel-panel="1"]:not(.kp-hidden)');
                const opts = panel ? [...panel.querySelectorAll('[role="option"]')] : [];
                const rowOverlaps = [];
                let prevRect = null;
                for (let i = 0; i < opts.length; i += 1) {
                  const r = opts[i].getBoundingClientRect();
                  if (prevRect && prevRect.bottom > r.top + 0.5) {
                    rowOverlaps.push({
                      idx: i,
                      overlapPx: Math.round((prevRect.bottom - r.top) * 10) / 10,
                    });
                  }
                  prevRect = r;
                }
                const headerTitle = panel?.querySelector('h2, h3, [data-tsel-title], .bt-tsel-head__title, .bt-tactile-select__title');
                const closeBtn = panel?.querySelector('[data-tsel-close="1"]');
                const pr = panel ? panel.getBoundingClientRect() : null;
                const tr = headerTitle ? headerTitle.getBoundingClientRect() : null;
                const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
                const closeOnHeaderRow =
                  !tr || !cr || !pr
                    ? true
                    : Math.abs(cr.top - tr.top) <= 20 && cr.right <= pr.right + 1;

                const opt = opts.find((el) => (el.textContent || '').includes('Finca Hartmann Geisha'));
                if (!(opt instanceof HTMLElement)) {
                  return { hasPicker: true, foundOpt: false, rowOverlaps, closeOnHeaderRow };
                }
                opt.click();
                const nameEl = document.querySelector('#bt-bag-name');
                const preview = document.querySelector('[data-screen="entry"] [data-bag-preview="1"]');
                return {
                  hasPicker: true,
                  foundOpt: true,
                  optionCount: opts.length,
                  rowOverlaps,
                  closeOnHeaderRow,
                  hash: window.location.hash,
                  heading: document.querySelector('[data-entry-heading="1"]')?.textContent?.trim() ?? '',
                  nameVal: nameEl instanceof HTMLInputElement ? nameEl.value : '',
                  hasListAttr: nameEl instanceof HTMLInputElement ? nameEl.hasAttribute('list') : null,
                  flipped: preview?.getAttribute('data-bag-flipped') ?? null,
                };
              })()`,
              returnByValue: true,
            },
            18000,
          );
          const bt148 = bt148PickRes?.result?.value;
          const bt148Tag = `${vp.name} (${vp.width}x${vp.height}) #/entry [BT-148..BT-151 Saved Edit Reload]`;
          if (bt148?.rowOverlaps?.length > 0) {
            hardFailures.push(
              `[${bt148Tag}] BT-151 #bt-entry-saved-picker option rows overlap: ${bt148.rowOverlaps.map((o) => `row#${o.idx}(+${o.overlapPx}px)`).join(", ")}`,
            );
          }
          if (bt148?.closeOnHeaderRow === false) {
            hardFailures.push(
              `[${bt148Tag}] BT-151 #bt-entry-saved-picker close button wrapped off header row or clipped.`,
            );
          }
          if (
            !bt148?.hasPicker ||
            !bt148?.foundOpt ||
            !String(bt148.hash || "").includes("?edit=") ||
            bt148.nameVal !== "Finca Hartmann Geisha" ||
            bt148.hasListAttr !== false ||
            bt148.flipped !== "false"
          ) {
            hardFailures.push(
              `[${bt148Tag}] Saved-coffee edit picker failed (picker=${bt148?.hasPicker}, opt=${bt148?.foundOpt}, hash="${bt148?.hash}", name="${bt148?.nameVal}", list=${bt148?.hasListAttr}, flipped=${bt148?.flipped}).`,
            );
          } else {
            await cdp.send("Page.reload", { ignoreCache: true });
            const rDeadline = Date.now() + 4000;
            while (Date.now() < rDeadline) {
              const rOk = await cdp.send(
                "Runtime.evaluate",
                { expression: "Boolean(window.__BEANTELLIGENCE_READY__ && document.querySelector('#bt-bag-name')?.value)", returnByValue: true },
                10000,
              );
              if (rOk?.result?.value === true) break;
              await sleep(100);
            }
            const bt150Res = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const nameEl = document.querySelector('#bt-bag-name');
                  const roasterEl = document.querySelector('#bt-bag-roaster');
                  const preview = document.querySelector('[data-screen="entry"] [data-bag-preview="1"]');
                  return {
                    hash: window.location.hash,
                    heading: document.querySelector('[data-entry-heading="1"]')?.textContent?.trim() ?? '',
                    nameVal: nameEl instanceof HTMLInputElement ? nameEl.value : '',
                    roasterVal: roasterEl instanceof HTMLInputElement ? roasterEl.value : '',
                    flipped: preview?.getAttribute('data-bag-flipped') ?? null,
                  };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            const bt150 = bt150Res?.result?.value;
            if (
              !bt150 ||
              bt150.heading !== "Edit Saved Coffee" ||
              bt150.nameVal !== "Finca Hartmann Geisha" ||
              bt150.roasterVal !== "La Cabra" ||
              bt150.flipped !== "false"
            ) {
              hardFailures.push(
                `[${bt148Tag}] BT-150 reload at #/entry?edit=<id> lost edit state (hash="${bt150?.hash}", heading="${bt150?.heading}", name="${bt150?.nameVal}", roaster="${bt150?.roasterVal}", flipped=${bt150?.flipped}).`,
              );
            }
          }
          await cdp.send(
            "Runtime.evaluate",
            { expression: "sessionStorage.removeItem('beantelligence:qa-sandbox:v6'); window.location.hash = '#/entry';" },
            18000,
          );
          await cdp.send("Page.reload", { ignoreCache: true });

          // S8-PLATFORM-CDP-DROPDOWN-AND-CORE-BRIDGE-PREP:
          // Interactive #/entry (Enter Manually) verification on mobile-390 & laptop-1280:
          //   1. Assert Start Fresh ([data-entry-clear-all="1"]) is visible & >= 44px tall.
          //   2. Open custom Origin & Region TactileSelectDropdowns ([aria-haspopup="listbox"]),
          //      assert [role="listbox"] opens unclipped inside the viewport with >= 1 option,
          //      0 horizontal overflow, and 0 native <select> elements!
          await cdp.send("Page.navigate", { url: `${BASE_URL}#/entry` });
          for (let waitTry = 0; waitTry < 20; waitTry += 1) {
            await sleep(80);
            const readyRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `Boolean(document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]'))`,
                returnByValue: true,
              },
              10000,
            );
            if (readyRes?.result?.value === true) break;
          }
          await sleep(140);
          const entryPrep = await cdp.send(
            "Runtime.evaluate",
            {
              expression: `(() => {
                const manualTab = document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]');
                if (manualTab) manualTab.click();
                const clearBtn = document.querySelector('[data-screen="entry"] [data-entry-clear-all="1"]');
                const cr = clearBtn ? clearBtn.getBoundingClientRect() : null;
                return {
                  hasManualTab: Boolean(manualTab),
                  nativeSelectCount: document.querySelectorAll('select').length,
                  startFresh: cr ? {
                    w: Math.round(cr.width),
                    h: Math.round(cr.height),
                    left: Math.round(cr.left),
                    right: Math.round(cr.right),
                    top: Math.round(cr.top),
                    bottom: Math.round(cr.bottom),
                  } : null,
                  vw: window.innerWidth,
                  vh: window.innerHeight,
                };
              })()`,
              returnByValue: true,
            },
            18000,
          );
          await sleep(160);
          const ep = entryPrep?.result?.value;
          const entryTag = `${vp.name} (${vp.width}x${vp.height}) #/entry [Manual Dropdowns & Start Fresh]`;
          const dropdownChecks = {};
          if (!ep || !ep.hasManualTab) {
            hardFailures.push(`[${entryTag}] Missing [data-entry-tab="manual"] button.`);
          } else {
            if (ep.nativeSelectCount > 0) {
              hardFailures.push(`[${entryTag}] Found ${ep.nativeSelectCount} native <select> element(s) on manual entry form.`);
            }
            if (!ep.startFresh || ep.startFresh.h < 44 || ep.startFresh.w < 44) {
              hardFailures.push(
                `[${entryTag}] Start Fresh ([data-entry-clear-all="1"]) missing or < 44px (${ep.startFresh ? `${ep.startFresh.w}x${ep.startFresh.h}` : "missing"}).`,
              );
            } else if (ep.startFresh.right > ep.vw + 1 || ep.startFresh.left < -1) {
              hardFailures.push(
                `[${entryTag}] Start Fresh button clipped horizontally (left=${ep.startFresh.left}, right=${ep.startFresh.right}, vw=${ep.vw}).`,
              );
            }

            for (const ddId of ["bt-bag-origin", "bt-bag-region"]) {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const trig = document.querySelector('#${ddId}[aria-haspopup="listbox"]');
                    if (trig) {
                      trig.scrollIntoView({ block: 'center', behavior: 'instant' });
                      trig.click();
                    }
                  })()`,
                },
                18000,
              );
              await sleep(160);
              const ddRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const wrap = document.querySelector('[data-tactile-select="${ddId}"]');
                    const trig = wrap ? wrap.querySelector('[aria-haspopup="listbox"]') : document.querySelector('#${ddId}[aria-haspopup="listbox"]');
                    const expanded = trig ? trig.getAttribute('aria-expanded') : null;
                    const listId = trig ? trig.getAttribute('aria-controls') : null;
                    const lbById = listId ? document.getElementById(listId) : null;
                    const panel =
                      (lbById ? lbById.closest('[data-tsel-panel="1"]:not(.kp-hidden)') : null) ||
                      document.querySelector('[data-tsel-panel="1"]:not(.kp-hidden)');
                    const lb = lbById || (panel ? panel.querySelector('[role="listbox"]') : null);
                    const opts = lb ? lb.querySelectorAll('[role="option"]').length : 0;
                    const pr = panel ? panel.getBoundingClientRect() : null;
                    const lr = lb ? lb.getBoundingClientRect() : null;
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const nativeSelects = document.querySelectorAll('select').length;
                    const closeBtn = panel ? panel.querySelector('[data-tsel-close="1"]') : null;
                    if (closeBtn) closeBtn.click();
                    return {
                      expanded,
                      panelOpen: Boolean(panel),
                      optionCount: opts,
                      overflowPx,
                      nativeSelects,
                      vw: window.innerWidth,
                      vh: window.innerHeight,
                      panelRect: pr ? { l: Math.round(pr.left), r: Math.round(pr.right), t: Math.round(pr.top), b: Math.round(pr.bottom), w: Math.round(pr.width), h: Math.round(pr.height) } : null,
                      listRect: lr ? { l: Math.round(lr.left), r: Math.round(lr.right), t: Math.round(lr.top), b: Math.round(lr.bottom), w: Math.round(lr.width), h: Math.round(lr.height) } : null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              await sleep(80);
              const dd = ddRes?.result?.value;
              dropdownChecks[ddId] = dd;
              if (!dd || dd.expanded !== "true" || !dd.panelOpen || !dd.listRect) {
                hardFailures.push(`[${entryTag}] Dropdown #${ddId} failed to open [role="listbox"].`);
              } else {
                if (dd.optionCount < 1) {
                  hardFailures.push(`[${entryTag}] Dropdown #${ddId} listbox rendered 0 options.`);
                }
                if (dd.nativeSelects > 0) {
                  hardFailures.push(`[${entryTag}] Dropdown #${ddId} rendered native <select> elements.`);
                }
                if (dd.overflowPx > 1) {
                  hardFailures.push(`[${entryTag}] Dropdown #${ddId} caused horizontal overflow (+${dd.overflowPx}px).`);
                }
                const r = dd.listRect;
                if (r.w < 140 || r.h < 60 || r.l < -1 || r.r > dd.vw + 1 || r.t < -1 || r.b > dd.vh + 1) {
                  hardFailures.push(
                    `[${entryTag}] Dropdown #${ddId} [role="listbox"] clipped/collapsed (${r.w}x${r.h} at [${r.l},${r.t}..${r.r},${r.b}] in ${dd.vw}x${dd.vh}).`,
                  );
                }
              }
            }

            // BT-113: Open #bt-bag-roaster-pick inside transformed 3D .bt-bag-label-card and assert:
            //   1. Backdrop spans full viewport (not trapped inside 3D card containing block)
            //   2. document.elementFromPoint(dialogCenterX, dialogCenterY) hits INSIDE the open dialog
            //   3. document.elementFromPoint(flipBtnX, flipBtnY) hits dialog/backdrop — NEVER Flip Specs or card underneath!
            const flipCoordsRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const trig = document.querySelector('#bt-bag-roaster-pick[aria-haspopup="listbox"]');
                  if (trig instanceof HTMLElement) {
                    trig.scrollIntoView({ block: 'center', behavior: 'instant' });
                  }
                  const flipBtn = document.querySelector('[data-screen="entry"] [data-bag-face-front="1"] [data-lab-drawer-btn="1"]');
                  const fr = flipBtn ? flipBtn.getBoundingClientRect() : null;
                  if (trig instanceof HTMLElement) trig.click();
                  return {
                    hasTrig: Boolean(trig),
                    flipX: fr ? Math.round(fr.left + fr.width / 2) : null,
                    flipY: fr ? Math.round(fr.top + fr.height / 2) : null,
                  };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            await sleep(160);
            const fc = flipCoordsRes?.result?.value;
            const modalHitRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const trig = document.querySelector('#bt-bag-roaster-pick[aria-haspopup="listbox"]');
                  const listId = trig ? trig.getAttribute('aria-controls') : null;
                  const lb = listId ? document.getElementById(listId) : null;
                  const panel =
                    (lb ? lb.closest('[data-tsel-panel="1"]:not(.kp-hidden)') : null) ||
                    document.querySelector('[data-tsel-panel="1"]:not(.kp-hidden)');
                  const backdrop =
                    (panel?.previousElementSibling?.matches?.('[data-tsel-backdrop="1"]:not(.kp-hidden)')
                      ? panel.previousElementSibling
                      : null) ||
                    document.querySelector('[data-tsel-backdrop="1"]:not(.kp-hidden)');
                  const vw = document.documentElement.clientWidth || window.innerWidth;
                  const vh = document.documentElement.clientHeight || window.innerHeight;
                  const br = backdrop ? backdrop.getBoundingClientRect() : null;
                  const pr = panel ? panel.getBoundingClientRect() : null;
                  const describeEl = (el) => {
                    if (!el) return 'null';
                    const id = el.id ? '#' + el.id : '';
                    const cls = (el.className || '').toString().trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.');
                    return el.tagName.toLowerCase() + id + (cls ? '.' + cls : '');
                  };

                  let centerInPanel = false;
                  let centerHitDesc = 'null';
                  if (panel && pr && pr.width > 10 && pr.height > 10) {
                    const cx = Math.max(2, Math.min(vw - 2, Math.round(pr.left + pr.width / 2)));
                    const cy = Math.max(2, Math.min(vh - 2, Math.round(pr.top + pr.height / 2)));
                    const hit = document.elementFromPoint(cx, cy);
                    centerInPanel = Boolean(hit && panel.contains(hit));
                    centerHitDesc = describeEl(hit);
                  }

                  let flipInModal = true;
                  let flipHitDesc = 'skipped';
                  const fx = ${JSON.stringify(fc?.flipX ?? null)};
                  const fy = ${JSON.stringify(fc?.flipY ?? null)};
                  if (panel && typeof fx === 'number' && typeof fy === 'number' && fx >= 1 && fx <= vw - 1 && fy >= 1 && fy <= vh - 1) {
                    const hitFlip = document.elementFromPoint(fx, fy);
                    const inPanel = Boolean(hitFlip && panel.contains(hitFlip));
                    const inBackdrop = Boolean(hitFlip && backdrop && backdrop.contains(hitFlip));
                    flipInModal = inPanel || inBackdrop;
                    flipHitDesc = inPanel ? 'panel' : inBackdrop ? 'backdrop' : describeEl(hitFlip);
                  }

                  const closeBtn = panel ? panel.querySelector('[data-tsel-close="1"]') : null;
                  if (closeBtn instanceof HTMLElement) closeBtn.click();
                  return {
                    panelOpen: Boolean(panel),
                    backdropRect: br ? { l: Math.round(br.left), t: Math.round(br.top), w: Math.round(br.width), h: Math.round(br.height) } : null,
                    panelRect: pr ? { w: Math.round(pr.width), h: Math.round(pr.height) } : null,
                    vw,
                    vh,
                    centerInPanel,
                    centerHitDesc,
                    flipInModal,
                    flipHitDesc,
                  };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            await sleep(80);
            const mh = modalHitRes?.result?.value;
            results.push({ vp: vp.name, route: "entry-roaster-modal-hit", roasterModalHit: mh });
            if (!fc?.hasTrig || !mh || !mh.panelOpen || !mh.backdropRect) {
              hardFailures.push(`[${entryTag}] BT-113 #bt-bag-roaster-pick modal or backdrop failed to open.`);
            } else {
              if (mh.backdropRect.w < mh.vw - 2 || mh.backdropRect.h < mh.vh - 2) {
                hardFailures.push(
                  `[${entryTag}] BT-113 #bt-bag-roaster-pick backdrop trapped inside transformed ancestor (${mh.backdropRect.w}x${mh.backdropRect.h} < viewport ${mh.vw}x${mh.vh})`,
                );
              }
              if (!mh.centerInPanel) {
                hardFailures.push(
                  `[${entryTag}] BT-113 elementFromPoint(dialogCenter) missed Pick Roaster dialog (hit ${mh.centerHitDesc})`,
                );
              }
              if (!mh.flipInModal) {
                hardFailures.push(
                  `[${entryTag}] BT-113 elementFromPoint(Flip Specs overlap) bled through Pick Roaster modal (hit ${mh.flipHitDesc})`,
                );
              }
            }

            // BT-106 & BT-109: Audit touch-target heights (>= 44px) and zero '...' truncation on [data-bag-preview]
            // across BOTH Bag Front AND Flipped Back after switching to Enter Manually!
            const auditEntryFace = async (faceLabel) => {
              const faceRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const hasHiddenAnc = (el) => {
                      let cur = el;
                      while (cur && cur.nodeType === 1) {
                        if (cur.hasAttribute('hidden') || cur.classList?.contains('kp-hidden')) return true;
                        const s = getComputedStyle(cur);
                        if (s.display === 'none' || s.visibility === 'hidden') return true;
                        cur = cur.parentElement;
                      }
                      return false;
                    };
                    const root = document.querySelector('[data-screen="entry"]');
                    if (!root) return { under44: [], truncatedSpecs: [], flipped: null };
                    const preview = root.querySelector('[data-bag-preview="1"]');
                    const flipped = preview ? preview.getAttribute('data-bag-flipped') : null;
                    const faceSel = ${JSON.stringify(faceLabel)} === 'front'
                      ? '[data-bag-face-front="1"]'
                      : '[data-bag-face-back="1"]';
                    const targetSel = ${JSON.stringify(faceLabel)} === 'front'
                      ? '#bt-bag-roaster, #bt-bag-roaster-pick, #bt-bag-name, #bt-bag-origin, #bt-bag-region, #bt-bag-notes, #bt-bag-notes-pick, [data-bag-face-front="1"] [data-lab-drawer-btn="1"], [data-entry-clear-all="1"], [data-entry-primary-btn="1"], [data-bag-front-fields="1"] .bt-tactile-select__pill-trigger, [data-bag-front-fields="1"] .bt-tactile-select__trigger'
                      : '#bt-bag-varietal, #bt-bag-varietal-pick, [data-bag-face-back="1"] [data-lab-drawer-btn="1"], [data-lab-drawer="1"] [data-lab-drawer-btn="1"], [data-lab-drawer="1"] .bt-tactile-select__pill-trigger, [data-lab-drawer="1"] .bt-tactile-select__trigger';
                    const seenTargets = new Set();
                    const under44 = [];
                    for (const el of root.querySelectorAll(targetSel)) {
                      if (seenTargets.has(el) || !el.isConnected || hasHiddenAnc(el)) continue;
                      seenTargets.add(el);
                      const r = el.getBoundingClientRect();
                      if (r.width <= 1 || r.height <= 1) continue;
                      const h = Math.round(r.height);
                      const w = Math.round(r.width);
                      if (h < 44) {
                        under44.push({
                          el: el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\\s+/).join('.'),
                          w,
                          h,
                        });
                      }
                    }

                    const truncatedSpecs = [];
                    const faceEl = preview ? preview.querySelector(faceSel) : null;
                    if (faceEl) {
                      const specSel = ${JSON.stringify(faceLabel)} === 'front'
                        ? '[data-preview-spec-badge="1"], [data-preview-meta="1"], [data-preview-notes="1"] > *'
                        : '.bt-bag-back-face__kicker, [data-bag-back-specs="1"] *, [data-bag-back-elev="1"] *';
                      for (const el of faceEl.querySelectorAll(specSel)) {
                        if (!el.isConnected || el instanceof SVGElement || hasHiddenAnc(el)) continue;
                        if (el.children.length > 0 && el.querySelector('span, strong, b, em')) continue;
                        const cw = Math.round(el.clientWidth);
                        const sw = Math.round(el.scrollWidth);
                        if (cw <= 1) continue;
                        if (sw - cw > 1) {
                          truncatedSpecs.push({
                            el: el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\\s+/).join('.'),
                            text: (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 48),
                            scrollW: sw,
                            clientW: cw,
                          });
                        }
                      }
                    }
                    return { under44, truncatedSpecs, flipped };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              return faceRes?.result?.value ?? { under44: [], truncatedSpecs: [], flipped: null };
            };

            const frontAudit = await auditEntryFace("front");
            if (frontAudit.under44.length > 0) {
              hardFailures.push(
                `[${entryTag}] BT-106 Bag Front control(s) < 44px tall: ${frontAudit.under44.map((c) => `${c.el}(${c.w}x${c.h})`).join(", ")}`,
              );
            }
            if (frontAudit.truncatedSpecs.length > 0) {
              hardFailures.push(
                `[${entryTag}] BT-109 Bag Front spec text truncated: ${frontAudit.truncatedSpecs.map((c) => `${c.el} "${c.text}" (${c.scrollW}>${c.clientW})`).join(", ")}`,
              );
            }

            // Flip 3D Bag to Back face and audit Flipped Back touch targets + spec truncation
            await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const btn = document.querySelector('[data-screen="entry"] [data-bag-face-front="1"] [data-lab-drawer-btn="1"]');
                  if (btn instanceof HTMLElement) {
                    btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                    btn.click();
                  }
                })()`,
              },
              18000,
            );
            await sleep(220);
            const backAudit = await auditEntryFace("back");
            if (backAudit.flipped !== "true") {
              hardFailures.push(`[${entryTag}] BT-106 Clicking [data-lab-drawer-btn] did not flip bag card (data-bag-flipped=${backAudit.flipped}).`);
            }
            if (backAudit.under44.length > 0) {
              hardFailures.push(
                `[${entryTag}] BT-106 Flipped Back control(s) < 44px tall: ${backAudit.under44.map((c) => `${c.el}(${c.w}x${c.h})`).join(", ")}`,
              );
            }
            if (backAudit.truncatedSpecs.length > 0) {
              hardFailures.push(
                `[${entryTag}] BT-109 Flipped Back spec text truncated: ${backAudit.truncatedSpecs.map((c) => `${c.el} "${c.text}" (${c.scrollW}>${c.clientW})`).join(", ")}`,
              );
            }
            // Flip cleanly back to Front
            await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const btn = document.querySelector('[data-screen="entry"] [data-bag-face-back="1"] [data-lab-drawer-btn="1"]');
                  if (btn instanceof HTMLElement) btn.click();
                })()`,
              },
              18000,
            );
            await sleep(120);
          }
          results.push({
            vp: vp.name,
            route: "entry-manual-dropdowns",
            entryManualDropdowns: { startFresh: ep?.startFresh ?? null, dropdowns: dropdownChecks },
          });
        }

        // Sprint 9 (#/lab-loaded) + BT-114 (SCA Control Chart mode) + Sprint 10 (3-Area Lab & 390x460 Keyboard):
        // Seed a realistic multi-origin Tasting + CVA + Shop Passport workspace strictly inside ?qa=1
        // sessionStorage and audit:
        //   - Charts & Graphs + BT-114 SCA Control Chart on mobile-360, mobile-390, laptop-1280
        //   - Calculators ([data-lab-subarea="calculators"]) & Barista Tools ([data-lab-subarea="tools"])
        //     across mobile-360, mobile-390, landscape-844, laptop-1280
        //   - Simulated 390x460 mobile keyboard visibility check on Calculators & Barista Tools inputs
        if (
          vp.name === "mobile-360" ||
          vp.name === "mobile-390" ||
          vp.name === "landscape-844" ||
          vp.name === "laptop-1280"
        ) {
          const labHistoryCsv = [
            "schema_version,id,coffee_id,saved_at,cupping_date,mode,roaster,coffee_name,origin,process,roast_level,elevation_class,roast_date,days_since_roast,varietal,bag_notes,brew_method,brew_attempt,brew_dose_g,brew_water_g,brew_ratio,brew_temp_f,brew_grind_target_um,brew_time_s,fragrance,aroma,fragrance_aroma,flavor,aftertaste,acidity,body,balance,overall,sweetness,total_score,score_kind,general_notes,my_rating_stars,make_again,q_smell,q_taste,q_acidity,q_sweetness,q_body,flavors_liked,dial_symptom,dial_locked,brew_tds_pct,brew_ey_pct",
            `6,lab-t1,lab-bag-1,2026-12-20T12:00:00Z,2026-12-20,cva,Sey Coffee,Worka Sakaro,Ethiopia,washed,light,very_high,2026-12-08,12,Heirloom,"Jasmine, White Peach, Bergamot",Hario V60,1,15,250,16.7,205,610,165,8.5,8.5,8.5,8.5,8.2,8.5,7.8,8.3,8.5,8.4,88.5,cva_affective,Silky floral sweetness,5,yes,good,good,good,good,okay,"Jasmine, White Peach",great,true,1.36,20.4`,
            `6,lab-t2,lab-bag-2,2026-12-24T12:00:00Z,2026-12-24,quick,Dak Coffee Roasters,Milky Cake,Colombia,thermal_shock,light,high,2026-12-10,14,Pink Bourbon,"Cardamom, Pistachio, Vanilla",Hario V60,1,15,250,16.7,203,640,155,,,,,,,,,,,,quick,Bright spice slightly sharp,3.5,yes,okay,okay,notgood,okay,okay,"Cardamom",sour,false,1.22,17.8`,
            `6,lab-t3,lab-bag-2,2026-12-26T12:00:00Z,2026-12-26,cva,Dak Coffee Roasters,Milky Cake,Colombia,thermal_shock,light,high,2026-12-10,16,Pink Bourbon,"Cardamom, Pistachio, Vanilla",Hario V60,2,15,255,17.0,206,580,175,8.4,8.4,8.4,8.6,8.3,8.2,8.1,8.4,8.5,8.6,89.0,cva_affective,Dialed-in sweet spot!,5,yes,good,good,good,good,good,"Cardamom, Vanilla",great,true,1.38,20.7`,
            `6,lab-t4,lab-bag-3,2026-12-28T12:00:00Z,2026-12-28,quick,Onyx Coffee Lab,Monarch,Colombia,natural,medium_dark,high,2026-12-05,23,Blend,"Dark Chocolate, Cherry, Red Wine",AeroPress,1,16,240,15.0,198,540,130,,,,,,,,,,,,quick,Rich syrupy cocoa,4.5,yes,good,good,okay,good,good,"Dark Chocolate, Cherry",great,false,1.44,19.9`,
            `6,lab-t5,lab-bag-1,2026-12-29T12:00:00Z,2026-12-29,quick,Sey Coffee,Worka Sakaro,Ethiopia,washed,light,very_high,2026-12-08,21,Heirloom,"Jasmine, White Peach, Bergamot",Hario V60,2,15,260,17.3,204,600,170,,,,,,,,,,,,quick,Tea-like clarity in lower SCA Ideal,4.5,yes,good,good,good,good,okay,"Jasmine, Bergamot",great,false,1.21,19.8`,
          ].join("\n");
          const labShopsCsv = [
            "Row,Date,Shop,City,Region,Country,Drink,Menu Name,Hot or Iced,Size,Amount,Unit,Currency,Price,Overall,Beans,Order Again,Worth the Price,Favorite,Notes",
            "shop-1,2026-12-21,Sey Coffee,Brooklyn,NY,USA,Pour-Over,Worka Sakaro,Hot,10 oz,10,oz,$,7.00,Good,Ethiopia,Yes,Yes,yes,Floral clarity",
            "shop-2,2026-12-27,Dayglow Coffee,Los Angeles,CA,USA,Cortado,House Cortado,Iced,6 oz,6,oz,$,6.25,Good,Colombia,Yes,Yes,yes,Velvet texture",
          ].join("\n");
          const labSeedSave = JSON.stringify({
            schema: "beantelligence-save-v6",
            version: 6,
            exportedAt: "2026-12-30T12:00:00.000Z",
            keys: {
              "brew-and-cup-history-v1": labHistoryCsv,
              "brew-and-cup-shops-v1": labShopsCsv,
            },
            extraKeys: {
              "beantelligence-session-v1": JSON.stringify({
                activeCoffeeId: "lab-bag-1",
                activeMethodId: "v60",
              }),
            },
          });
          await cdp.send(
            "Runtime.evaluate",
            {
              expression: `sessionStorage.setItem('beantelligence:qa-sandbox:v6', ${JSON.stringify(labSeedSave)}); window.location.hash = '#/lab';`,
            },
            18000,
          );
          await cdp.send("Page.reload", { ignoreCache: true });
          for (let waitTry = 0; waitTry < 60; waitTry += 1) {
            await sleep(100);
            const labReady = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `Boolean(document.querySelector('[data-screen="lab"] [data-lab-scope-mode="control"]'))`,
                returnByValue: true,
              },
              10000,
            );
            if (labReady?.result?.value === true) break;
          }
          await sleep(SOFTWARE_GL ? 600 : 300);

          const evaluateLabProbe = (probeData, llTag) => {
            if (!probeData) return;
            results.push({ vp: vp.name, ...probeData });
            if (probeData.horizontalOverflowPx > 1) {
              hardFailures.push(`[${llTag}] Horizontal overflow: +${probeData.horizontalOverflowPx}px`);
            }
            if (probeData.nativeSelects.length > 0) {
              hardFailures.push(`[${llTag}] Native <select> in DOM: ${probeData.nativeSelects.join(", ")}`);
            }
            if (probeData.nativeCheckboxes.length > 0) {
              hardFailures.push(`[${llTag}] Native checkbox in DOM: ${probeData.nativeCheckboxes.join(", ")}`);
            }
            if (probeData.nestedCards?.length > 0) {
              hardFailures.push(`[${llTag}] Nested card-in-card violation: ${probeData.nestedCards.join(", ")}`);
            }
            if (probeData.nestedButtons?.length > 0) {
              hardFailures.push(`[${llTag}] Nested button violation: ${probeData.nestedButtons.join(", ")}`);
            }
            if (probeData.lowContrastViolations?.length > 0) {
              hardFailures.push(
                `[${llTag}] WCAG contrast collision (<3.0:1): ${probeData.lowContrastViolations.slice(0, 6).map((c) => `${c.el}(${c.ratio}:1 ${c.fg} on ${c.bg})`).join(", ")}`,
              );
            }
            const lab = probeData.labSvgAudit;
            if (lab) {
              if (lab.nanSvgAttrs.length > 0) {
                hardFailures.push(
                  `[${llTag}] SVG NaN/Infinity attribute(s): ${lab.nanSvgAttrs.map((a) => `${a.el}@${a.attr}="${a.val}"`).join(", ")}`,
                );
              }
              if (lab.nanDomTexts?.length > 0) {
                hardFailures.push(
                  `[${llTag}] Raw NaN/Infinity text rendered in DOM: ${lab.nanDomTexts.map((t) => `${t.el}("${t.text}")`).join(", ")}`,
                );
              }
              if (lab.tinySvgTexts.length > 0) {
                hardFailures.push(
                  `[${llTag}] SVG text below 11.5px / 10px height floor: ${lab.tinySvgTexts.map((t) => `"${t.text}"(${t.renderedFontPx}px,h=${t.rectH}px)`).join(", ")}`,
                );
              }
              if (lab.ellipsisSvgTexts.length > 0) {
                hardFailures.push(
                  `[${llTag}] SVG text ellipsis truncation: ${lab.ellipsisSvgTexts.map((t) => `"${t.text}"`).join(", ")}`,
                );
              }
              if (lab.overlappingSvgTexts.length > 0) {
                hardFailures.push(
                  `[${llTag}] BT-114/Lab overlapping sibling <svg> text labels: ${lab.overlappingSvgTexts.map((o) => `"${o.a}"<->"${o.b}"(${o.overlapPx})`).join(", ")}`,
                );
              }
              if (lab.markerTextCollisions?.length > 0) {
                hardFailures.push(
                  `[${llTag}] BT-114 SCA Control Chart data marker overlaps <svg> text label: ${lab.markerTextCollisions.map((m) => `${m.marker} -> "${m.text}"`).join(", ")}`,
                );
              }
              if (lab.under44LabControls.length > 0) {
                hardFailures.push(
                  `[${llTag}] #/lab interactive filter/tab trigger(s) < 44px: ${lab.under44LabControls.map((c) => `${c.el}(${c.w}x${c.h})`).join(", ")}`,
                );
              }
            }
          };

          if (vp.name === "mobile-360" || vp.name === "mobile-390" || vp.name === "laptop-1280") {
            const labLoadedRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: buildGeometryProbeExpression("lab-loaded"),
                returnByValue: true,
              },
              18000,
            );
            evaluateLabProbe(
              labLoadedRes?.result?.value ?? null,
              `${vp.name} (${vp.width}x${vp.height}) #/lab [Populated 5-Brew Taste Balance]`,
            );

            // BT-114: Switch to SCA Control Chart mode ([data-lab-scope-mode="control"]) and audit SVG collisions + marker-vs-label overlap!
            const controlToggleRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const btn = document.querySelector('[data-screen="lab"] [data-lab-scope-mode="control"]');
                  if (!(btn instanceof HTMLElement)) return { clicked: false, pressed: null };
                  btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                  btn.click();
                  return { clicked: true, pressed: btn.getAttribute('aria-pressed') };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            await sleep(180);
            const ctrlToggle = controlToggleRes?.result?.value;
            const ctrlTag = `${vp.name} (${vp.width}x${vp.height}) #/lab [BT-114 SCA Control Chart]`;
            if (!ctrlToggle?.clicked || ctrlToggle.pressed !== "true") {
              hardFailures.push(
                `[${ctrlTag}] Failed to activate [data-lab-scope-mode="control"] (clicked=${ctrlToggle?.clicked}, aria-pressed=${ctrlToggle?.pressed}).`,
              );
            } else {
              const labControlRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: buildGeometryProbeExpression("lab-loaded-control"),
                  returnByValue: true,
                },
                18000,
              );
              evaluateLabProbe(labControlRes?.result?.value ?? null, ctrlTag);
            }
          }

          // Sprint 10: Audit Calculators ([data-lab-subarea="calculators"]) & Barista Tools ([data-lab-subarea="tools"])
          // across mobile-360, mobile-390, landscape-844, and laptop-1280 — including ALL 6 calculator sub-tabs
          // and ALL 3 barista tool sub-tabs on mobile-390 & laptop-1280 so all 9 SVG instruments are verified!
          const subAreaPlan = [
            {
              subArea: "calculators",
              tabAttr: "data-calc-tab",
              tabs:
                vp.name === "mobile-390" || vp.name === "laptop-1280"
                  ? ["yield", "refractometer", "caffeine", "value", "water", "grinder"]
                  : ["yield"],
            },
            {
              subArea: "tools",
              tabAttr: "data-tool-tab",
              tabs:
                vp.name === "mobile-390" || vp.name === "laptop-1280"
                  ? ["omni", "rest", "pacer"]
                  : ["omni"],
            },
          ];

          for (const plan of subAreaPlan) {
            const { subArea, tabAttr, tabs } = plan;
            const subToggleRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const btn = document.querySelector('[data-screen="lab"] [data-lab-subarea="${subArea}"]');
                  if (!(btn instanceof HTMLElement)) return { exists: false, active: false };
                  btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                  btn.click();
                  const active =
                    btn.getAttribute('aria-selected') === 'true' ||
                    btn.getAttribute('aria-pressed') === 'true' ||
                    btn.classList.contains('is-active');
                  return { exists: true, active };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            await sleep(200);
            const stInfo = subToggleRes?.result?.value;
            const baseSubTag = `${vp.name} (${vp.width}x${vp.height}) #/lab [Sprint 10 ${subArea}]`;
            if (!stInfo?.exists) {
              hardFailures.push(
                `[${baseSubTag}] Missing [data-lab-subarea="${subArea}"] tab trigger on #/lab.`,
              );
              continue;
            }
            if (!stInfo.active) {
              hardFailures.push(
                `[${baseSubTag}] Clicking [data-lab-subarea="${subArea}"] did not mark tab active.`,
              );
              continue;
            }

            for (const tabKey of tabs) {
              if (tabs.length > 1) {
                await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const tbtn = document.querySelector('[data-screen="lab"] [${tabAttr}="${tabKey}"]');
                      if (tbtn instanceof HTMLElement) {
                        tbtn.scrollIntoView({ block: 'center', behavior: 'instant' });
                        tbtn.click();
                      }
                    })()`,
                  },
                  18000,
                );
                await sleep(140);
              }
              const routeId = tabs.length > 1 ? `lab-${subArea}-${tabKey}` : `lab-${subArea}`;
              if (routeId === "lab-tools-pacer") {
                // BT-122: Rapidly tap 3x (~40ms spacing -> 10.0 g/s "TURBULENT STREAM") so needle-vs-label clearance is proven!
                for (let tapIdx = 0; tapIdx < 3; tapIdx += 1) {
                  await cdp.send(
                    "Runtime.evaluate",
                    {
                      expression: `(() => {
                        const tap = document.querySelector('[data-screen="lab"] [data-t3-tap]');
                        if (tap instanceof HTMLElement) tap.click();
                      })()`,
                    },
                    18000,
                  );
                  await sleep(40);
                }
                await sleep(80);
              }
              const subProbeRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: buildGeometryProbeExpression(routeId),
                  returnByValue: true,
                },
                18000,
              );
              evaluateLabProbe(
                subProbeRes?.result?.value ?? null,
                `${vp.name} (${vp.width}x${vp.height}) #/lab [Sprint 10 ${subArea}:${tabKey}]`,
              );
              if (routeId === "lab-tools-pacer") {
                await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const rst = document.querySelector('[data-screen="lab"] [data-t3-reset]');
                      if (rst instanceof HTMLElement) rst.click();
                    })()`,
                  },
                  18000,
                );
              }
            }
          }

          // Sprint 10 Kill-Criterion #5: Simulated 390x460 Mobile Keyboard Visibility Check on Calculators & Barista Tools
          if (vp.name === "mobile-390") {
            await cdp.send("Emulation.setDeviceMetricsOverride", {
              width: 390,
              height: 460,
              deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
              mobile: true,
            });
            await sleep(120);

            for (const kbSub of ["calculators", "tools"]) {
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const btn = document.querySelector('[data-screen="lab"] [data-lab-subarea="${kbSub}"]');
                    if (btn instanceof HTMLElement) btn.click();
                  })()`,
                },
                18000,
              );
              await sleep(160);

              const kbFocusRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const labRoot = document.querySelector('[data-screen="lab"]');
                    if (!labRoot) return { found: false };
                    const inputs = [...labRoot.querySelectorAll('input')].filter((el) => {
                      const t = (el.getAttribute('type') || 'text').toLowerCase();
                      if (['range', 'hidden', 'checkbox', 'radio', 'file', 'button', 'submit', 'reset'].includes(t)) return false;
                      if (el.closest('[hidden], .kp-hidden')) return false;
                      const st = getComputedStyle(el);
                      if (st.display === 'none' || st.visibility === 'hidden') return false;
                      const r = el.getBoundingClientRect();
                      return r.width > 10 && r.height > 10;
                    });
                    const target = inputs[0];
                    if (!target) return { found: false };
                    target.scrollIntoView({ block: 'center', behavior: 'instant' });
                    target.focus();
                    window.dispatchEvent(new Event('resize'));
                    return { found: true, id: target.id || target.name || target.className || 'input' };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              await sleep(260);
              const kbProbeRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const active = document.activeElement;
                    if (!(active instanceof HTMLInputElement)) {
                      return { activeTag: active ? active.tagName : null };
                    }
                    const ir = active.getBoundingClientRect();
                    const fontPx = Math.round(Number.parseFloat(getComputedStyle(active).fontSize) * 10) / 10;
                    const nav = document.querySelector('.bt-nav');
                    const navStyle = nav ? getComputedStyle(nav) : null;
                    const navRect = nav ? nav.getBoundingClientRect() : null;
                    const navHidden =
                      !nav ||
                      navStyle.display === 'none' ||
                      navStyle.visibility === 'hidden' ||
                      !navRect ||
                      navRect.height <= 1 ||
                      navRect.top >= 458;
                    const kbOpen = document.documentElement.classList.contains('bt-kb-open');

                    let labelEl = active.id ? document.querySelector('label[for="' + active.id + '"]') : null;
                    if (!labelEl) labelEl = active.closest('label');
                    if (!labelEl) {
                      const fieldWrap = active.closest('.kp-field, .bt-lab-field, .bt-calc-field, .bt-field');
                      if (fieldWrap) {
                        labelEl = fieldWrap.querySelector('label, .kp-label, [data-field-label]');
                      }
                    }
                    const lr = labelEl ? labelEl.getBoundingClientRect() : null;
                    const labelVisible = Boolean(lr && lr.width > 1 && lr.height > 1);
                    const idDesc = active.id ? '#' + active.id : (active.getAttribute('aria-label') || 'input');
                    active.blur();
                    return {
                      activeTag: 'INPUT',
                      id: idDesc,
                      fontPx,
                      kbOpen,
                      navHidden,
                      inputTop: Math.round(ir.top),
                      inputBottom: Math.round(ir.bottom),
                      labelVisible,
                      labelTop: lr ? Math.round(lr.top) : null,
                      labelBottom: lr ? Math.round(lr.bottom) : null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              await sleep(100);
              const kbFocus = kbFocusRes?.result?.value;
              const kb = kbProbeRes?.result?.value;
              const kbTag = `mobile-390 (390x460 KB) #/lab-${kbSub}`;
              results.push({ vp: "mobile-390", route: `lab-kb-${kbSub}`, labKeyboard: kb });
              if (!kbFocus?.found || kb?.activeTag !== "INPUT") {
                hardFailures.push(
                  `[${kbTag}] No focusable text/number <input> found in #/lab ${kbSub} sub-area.`,
                );
              } else {
                if (kb.fontPx < 15.9) {
                  hardFailures.push(
                    `[${kbTag}] Focused ${kb.id} computed font-size ${kb.fontPx}px < 16px (triggers iOS Safari auto-zoom).`,
                  );
                }
                if (!kb.navHidden) {
                  hardFailures.push(
                    `[${kbTag}] Bottom .bt-nav remained visible/occluding during 390x460 keyboard focus (kbOpen=${kb.kbOpen}).`,
                  );
                }
                if (kb.inputTop < 46 || kb.inputBottom > 452) {
                  hardFailures.push(
                    `[${kbTag}] Focused ${kb.id} outside visible 48..450px keyboard corridor (top=${kb.inputTop}px, bottom=${kb.inputBottom}px).`,
                  );
                }
                if (kb.labelVisible && (kb.labelTop < 46 || kb.labelBottom > 452)) {
                  hardFailures.push(
                    `[${kbTag}] Focused ${kb.id} label outside visible 48..450px corridor (labelTop=${kb.labelTop}px, labelBottom=${kb.labelBottom}px).`,
                  );
                }
              }
            }

            await cdp.send("Emulation.setDeviceMetricsOverride", {
              width: vp.width,
              height: vp.height,
              deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
              mobile: vp.mobile,
            });
            await sleep(100);
          }

          await cdp.send(
            "Runtime.evaluate",
            { expression: "sessionStorage.removeItem('beantelligence:qa-sandbox:v6');" },
            18000,
          );

          // Sprint 11 (v1.5.0 Gold Master): Audit xBloom NFC/Card drawer (#/entry), xBloom Multi-Pour Cockpit
          // & NDEF Hex Inspector (#/gear), 3D xBloom Studio (#/brew + BT-088 Start Pour above nav!),
          // and 390x460 keyboard visibility on #bt-entry-xbloom-input & #bt-xbloom-bind-uid-input!
          if (
            vp.name === "mobile-360" ||
            vp.name === "mobile-390" ||
            vp.name === "landscape-844" ||
            vp.name === "laptop-1280"
          ) {
            // 1. #/entry with xBloom NFC/Card drawer open (360, 390, 1280) + 390x460 keyboard focus on #bt-entry-xbloom-input
            if (vp.name !== "landscape-844") {
              await cdp.send("Page.navigate", { url: `${BASE_URL}#/entry` });
              for (let w = 0; w < 20; w += 1) {
                await sleep(80);
                const rdy = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `Boolean(document.querySelector('#bt-entry-xbloom-bar, #bt-entry-xbloom-toggle'))`,
                    returnByValue: true,
                  },
                  10000,
                );
                if (rdy?.result?.value === true) break;
              }
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    // BT-188/BT-189: #bt-entry-xbloom-bar lives inside [data-entry-ai-pane], so open AI tab if hidden
                    const aiPane = document.querySelector('[data-screen="entry"] [data-entry-ai-pane="1"]');
                    const aiTab = document.querySelector('[data-screen="entry"] [data-entry-tab="ai"]');
                    if (aiPane && aiPane.classList.contains('kp-hidden') && aiTab instanceof HTMLElement) {
                      aiTab.click();
                    }
                    // BT-152: Expand compact 1-line #bt-entry-xbloom-bar accordion first if collapsed
                    const bar = document.querySelector('#bt-entry-xbloom-bar');
                    if (bar instanceof HTMLElement && bar.getAttribute('aria-expanded') === 'false') {
                      bar.scrollIntoView({ block: 'center', behavior: 'instant' });
                      bar.click();
                    }
                    const btn = document.querySelector('#bt-entry-xbloom-toggle');
                    if (btn instanceof HTMLElement && btn.getAttribute('aria-expanded') !== 'true') {
                      btn.scrollIntoView({ block: 'center', behavior: 'instant' });
                      btn.click();
                    }
                  })()`,
                },
                18000,
              );
              await sleep(180);
              const entryXbRes = await cdp.send(
                "Runtime.evaluate",
                { expression: buildGeometryProbeExpression("entry-xbloom"), returnByValue: true },
                18000,
              );
              const entryXb = entryXbRes?.result?.value ?? null;
              if (entryXb) {
                results.push({ vp: vp.name, ...entryXb });
                const exTag = `${vp.name} (${vp.width}x${vp.height}) #/entry [Sprint 11 xBloom Drawer]`;
                if (entryXb.horizontalOverflowPx > 1) {
                  hardFailures.push(`[${exTag}] Horizontal overflow: +${entryXb.horizontalOverflowPx}px`);
                }
                if (entryXb.nativeSelects?.length > 0) {
                  hardFailures.push(`[${exTag}] Native <select> in DOM: ${entryXb.nativeSelects.join(", ")}`);
                }
              }

              if (vp.name === "mobile-390") {
                await cdp.send("Emulation.setDeviceMetricsOverride", {
                  width: 390,
                  height: 460,
                  deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
                  mobile: true,
                });
                await sleep(120);
                await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const el = document.querySelector('#bt-entry-xbloom-input');
                      if (el instanceof HTMLElement) {
                        el.scrollIntoView({ block: 'center', behavior: 'instant' });
                        el.focus();
                        window.dispatchEvent(new Event('resize'));
                      }
                    })()`,
                  },
                  18000,
                );
                await sleep(260);
                const exKbRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const active = document.activeElement;
                      if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) {
                        return { activeTag: active ? active.tagName : null };
                      }
                      const ir = active.getBoundingClientRect();
                      const fontPx = Math.round(Number.parseFloat(getComputedStyle(active).fontSize) * 10) / 10;
                      const nav = document.querySelector('.bt-nav');
                      const ns = nav ? getComputedStyle(nav) : null;
                      const nr = nav ? nav.getBoundingClientRect() : null;
                      const navHidden = !nav || ns.display === 'none' || ns.visibility === 'hidden' || !nr || nr.height <= 1 || nr.top >= 458;
                      const lbl = active.id ? document.querySelector('label[for="' + active.id + '"]') : null;
                      const lr = lbl ? lbl.getBoundingClientRect() : null;
                      active.blur();
                      // Collapse xBloom bar & restore manual tab cleanly so subsequent #/entry fold audits start in clean default state
                      const xbBar = document.querySelector('#bt-entry-xbloom-bar');
                      if (xbBar instanceof HTMLElement && xbBar.getAttribute('aria-expanded') === 'true') {
                        xbBar.click();
                      }
                      const manualTab = document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]');
                      if (manualTab instanceof HTMLElement && manualTab.getAttribute('aria-pressed') !== 'true') {
                        manualTab.click();
                      }
                      return {
                        activeTag: active.tagName,
                        id: '#' + active.id,
                        fontPx,
                        navHidden,
                        inputTop: Math.round(ir.top),
                        inputBottom: Math.round(ir.bottom),
                        labelVisible: Boolean(lr && lr.width > 1 && lr.height > 1),
                        labelTop: lr ? Math.round(lr.top) : null,
                        labelBottom: lr ? Math.round(lr.bottom) : null,
                      };
                    })()`,
                    returnByValue: true,
                  },
                  18000,
                );
                const exKb = exKbRes?.result?.value;
                results.push({ vp: "mobile-390", route: "entry-kb-xbloom", labKeyboard: exKb });
                const exKbTag = "mobile-390 (390x460 KB) #/entry-xbloom";
                if (!exKb || (exKb.activeTag !== "INPUT" && exKb.activeTag !== "TEXTAREA")) {
                  hardFailures.push(`[${exKbTag}] Could not focus #bt-entry-xbloom-input.`);
                } else {
                  if (exKb.fontPx < 15.9) hardFailures.push(`[${exKbTag}] #bt-entry-xbloom-input fontPx=${exKb.fontPx} < 16px.`);
                  if (!exKb.navHidden) hardFailures.push(`[${exKbTag}] .bt-nav not hidden during keyboard focus.`);
                  if (exKb.inputTop < 46 || exKb.inputBottom > 452) {
                    hardFailures.push(`[${exKbTag}] #bt-entry-xbloom-input outside 46..452px (${exKb.inputTop}..${exKb.inputBottom}).`);
                  }
                }
                await cdp.send("Emulation.setDeviceMetricsOverride", {
                  width: vp.width,
                  height: vp.height,
                  deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
                  mobile: vp.mobile,
                });
                await sleep(100);
              }
            }

            // 2. Sprint 12 (v1.6.0): #/gear 25-brewer catalog images, BT-143A zero-5-line Grinder Deck,
            // "What's this?" learning micro-card drawer, and Custom Per-Pulse Editor, followed by Sprint 11 xBloom Cockpit!
            await cdp.send("Page.navigate", { url: `${BASE_URL}#/gear` });
            for (let w = 0; w < 20; w += 1) {
              await sleep(80);
              const rdy = await cdp.send(
                "Runtime.evaluate",
                { expression: `Boolean(document.querySelector('[data-select-method="xbloom"]'))`, returnByValue: true },
                10000,
              );
              if (rdy?.result?.value === true) break;
            }

            if (vp.name === "mobile-390" || vp.name === "laptop-1280") {
              const s12Tag = `${vp.name} (${vp.width}x${vp.height}) #/gear [Sprint 12 25 Brewers + Learning + Custom Pulses]`;
              // 2a. Expand all 25 brewers and verify every brewer <img> decodes cleanly (naturalWidth > 0)
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const v60 = document.querySelector('[data-select-method="v60"]');
                    if (v60 instanceof HTMLElement) v60.click();
                    const toggleAll = document.querySelector('[data-screen="gear"] [data-toggle-all-methods="1"]');
                    if (toggleAll instanceof HTMLElement && toggleAll.getAttribute('aria-expanded') !== 'true') {
                      toggleAll.scrollIntoView({ block: 'center', behavior: 'instant' });
                      toggleAll.click();
                    }
                  })()`,
                },
                18000,
              );
              await sleep(160);
              // Force eager decode of any loading="lazy" tiles below the fold before inspecting naturalWidth
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(async () => {
                    const imgs = [...document.querySelectorAll('[data-screen="gear"] [data-select-method] img')];
                    for (const img of imgs) {
                      if (img instanceof HTMLImageElement) {
                        img.loading = 'eager';
                        img.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                      }
                    }
                    const deadline = Date.now() + 3000;
                    while (Date.now() < deadline) {
                      if (imgs.every((i) => i instanceof HTMLImageElement && i.complete && i.naturalWidth > 0)) break;
                      await new Promise((r) => setTimeout(r, 80));
                    }
                    window.scrollTo(0, 0);
                  })()`,
                  awaitPromise: true,
                },
                18000,
              );
              const brewersAuditRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const tiles = [...document.querySelectorAll('[data-screen="gear"] [data-select-method]')];
                    const brokenImgs = [];
                    let loadedCount = 0;
                    for (const tile of tiles) {
                      const id = tile.getAttribute('data-select-method') || 'unknown';
                      const img = tile.querySelector('img');
                      if (!(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth <= 0) {
                        brokenImgs.push(id);
                      } else {
                        loadedCount += 1;
                      }
                    }
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const gName = document.querySelector('[data-screen="gear"] [data-active-grinder-name]');
                    const gSetting = document.querySelector('[data-screen="gear"] [data-active-grinder-setting]');
                    const gAnalogy = document.querySelector('[data-screen="gear"] [data-active-grinder-analogy]');
                    const deckHead = document.querySelector('[data-screen="gear"] .bt-hardware-deck__head');
                    const gnr = gName ? gName.getBoundingClientRect() : null;
                    const gsr = gSetting ? gSetting.getBoundingClientRect() : null;
                    const gar = gAnalogy ? gAnalogy.getBoundingClientRect() : null;
                    const dhr = deckHead ? deckHead.getBoundingClientRect() : null;
                    const toggleAll = document.querySelector('[data-screen="gear"] [data-toggle-all-methods="1"]');
                    if (toggleAll instanceof HTMLElement && toggleAll.getAttribute('aria-expanded') === 'true') {
                      toggleAll.click();
                    }
                    return {
                      tileCount: tiles.length,
                      loadedCount,
                      brokenImgs,
                      overflowPx,
                      grinderNameRect: gnr ? { w: Math.round(gnr.width), h: Math.round(gnr.height), text: (gName.textContent || '').trim() } : null,
                      grinderSettingRect: gsr ? { w: Math.round(gsr.width), h: Math.round(gsr.height), text: (gSetting.textContent || '').trim() } : null,
                      analogyText: gAnalogy ? (gAnalogy.textContent || '').trim() : '',
                      analogyVisible: Boolean(gar && gar.height > 8),
                      deckHeadH: dhr ? Math.round(dhr.height) : null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const ba = brewersAuditRes?.result?.value;
              results.push({ vp: vp.name, route: "gear-s12-25-brewers", s12Brewers: ba });
              if (!ba || ba.tileCount !== 26) {
                hardFailures.push(`[${s12Tag}] Expected 26 brewer tiles after expanding catalog (incl. Philips 5500), found ${ba?.tileCount ?? 0}.`);
              }
              if (ba?.brokenImgs?.length > 0) {
                hardFailures.push(`[${s12Tag}] Broken brewer artwork <img> (naturalWidth=0): ${ba.brokenImgs.join(", ")}`);
              }
              if (ba && ba.overflowPx > 1) {
                hardFailures.push(`[${s12Tag}] Horizontal overflow with 25 brewers expanded: +${ba.overflowPx}px`);
              }
              // BT-143A: On 390x844, Grinder Deck name must stay compact (<= 48px, never wrapped to 5 lines!)
              if (vp.name === "mobile-390" && ba?.grinderNameRect) {
                if (ba.grinderNameRect.h > 48 || ba.grinderNameRect.w < 140) {
                  hardFailures.push(
                    `[${s12Tag} BT-143A] Grinder Deck name squeezed/wrapped excessively on 390x844 (${ba.grinderNameRect.w}x${ba.grinderNameRect.h}px, "${ba.grinderNameRect.text}").`,
                  );
                }
                if (ba.grinderSettingRect && ba.grinderSettingRect.h > 64) {
                  hardFailures.push(
                    `[${s12Tag} BT-143A] Grinder setting readout wrapped too tall on 390x844 (${ba.grinderSettingRect.w}x${ba.grinderSettingRect.h}px).`,
                  );
                }
              }

              // 2b. "What's this?" Beginner Learning Micro-Card Drawer (#gear-learn-toggle)
              const learnRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const tog = document.querySelector('#gear-learn-toggle');
                    if (!(tog instanceof HTMLElement)) return { exists: false };
                    tog.scrollIntoView({ block: 'center', behavior: 'instant' });
                    tog.click();
                    const body = document.querySelector('[data-learning-drawer="gear"] [data-learn-body="1"]');
                    const terms = [...document.querySelectorAll('[data-learning-drawer="gear"] [data-learn-term]')];
                    const geekBtn = document.querySelector('[data-learning-drawer="gear"] [data-learn-geek-toggle="1"]');
                    if (geekBtn instanceof HTMLElement) geekBtn.click();
                    const geekNote = document.querySelector('[data-learning-drawer="gear"] .bt-learn-geek-note:not(.kp-hidden)');
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const out = {
                      exists: true,
                      bodyOpen: Boolean(body && !body.classList.contains('kp-hidden')),
                      termCount: terms.length,
                      geekOpened: Boolean(geekNote && (geekNote.textContent || '').trim().length > 20),
                      overflowPx,
                    };
                    tog.click();
                    return out;
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const ln = learnRes?.result?.value;
              results.push({ vp: vp.name, route: "gear-s12-learning", s12Learning: ln });
              if (!ln?.exists || !ln.bodyOpen || (ln.termCount ?? 0) < 4 || !ln.geekOpened) {
                hardFailures.push(
                  `[${s12Tag}] "What's this?" learning drawer failed (exists=${ln?.exists}, open=${ln?.bodyOpen}, terms=${ln?.termCount ?? 0}, geekOpened=${ln?.geekOpened}).`,
                );
              }
              if (ln && ln.overflowPx > 1) {
                hardFailures.push(`[${s12Tag}] "What's this?" drawer horizontal overflow: +${ln.overflowPx}px`);
              }

              // 2c. 20-Year Custom Per-Pulse Recipe Editor (#bt-custom-pulses-toggle)
              const pulseRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const tog = document.querySelector('#bt-custom-pulses-toggle');
                    if (!(tog instanceof HTMLElement)) return { exists: false };
                    tog.scrollIntoView({ block: 'center', behavior: 'instant' });
                    tog.click();
                    const body = document.querySelector('[data-custom-pulse-editor="1"] [data-cp-body="1"]');
                    const bodyOpen = Boolean(body && !body.classList.contains('kp-hidden'));
                    const rowsBefore = document.querySelectorAll('[data-custom-pulse-editor="1"] .bt-pulse-row').length;
                    const addBtn = document.querySelector('#bt-custom-pulses-add');
                    if (addBtn instanceof HTMLElement) addBtn.click();
                    const rowsAfterAdd = document.querySelectorAll('[data-custom-pulse-editor="1"] .bt-pulse-row').length;
                    const applyBtn = document.querySelector('#bt-custom-pulses-apply');
                    if (applyBtn instanceof HTMLElement) applyBtn.click();
                    const activeTag = document.querySelector('[data-custom-pulse-editor="1"] [data-cp-active-tag="1"]');
                    const activeAfterApply = Boolean(activeTag && !activeTag.classList.contains('kp-hidden'));
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const resetBtn = document.querySelector('#bt-custom-pulses-reset');
                    if (resetBtn instanceof HTMLElement) resetBtn.click();
                    const activeAfterReset = Boolean(activeTag && !activeTag.classList.contains('kp-hidden'));
                    tog.click();
                    return {
                      exists: true,
                      bodyOpen,
                      rowsBefore,
                      rowsAfterAdd,
                      activeAfterApply,
                      activeAfterReset,
                      overflowPx,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const cp = pulseRes?.result?.value;
              results.push({ vp: vp.name, route: "gear-s12-custom-pulses", s12Pulses: cp });
              if (!cp?.exists || !cp.bodyOpen || (cp.rowsAfterAdd ?? 0) !== (cp.rowsBefore ?? 0) + 1) {
                hardFailures.push(
                  `[${s12Tag}] Custom Per-Pulse Editor failed to open/add row (exists=${cp?.exists}, open=${cp?.bodyOpen}, rows=${cp?.rowsBefore}->${cp?.rowsAfterAdd}).`,
                );
              }
              if (!cp?.activeAfterApply || cp?.activeAfterReset) {
                hardFailures.push(
                  `[${s12Tag}] Custom Per-Pulse Apply/Reset state mismatch (activeAfterApply=${cp?.activeAfterApply}, activeAfterReset=${cp?.activeAfterReset}).`,
                );
              }
              if (cp && cp.overflowPx > 1) {
                hardFailures.push(`[${s12Tag}] Custom Per-Pulse Editor horizontal overflow: +${cp.overflowPx}px`);
              }
              // 2d. Origami Cone vs Flat Wave Paper Shape-Shifter (#bt-shape-shifter-paper)
              const shapeRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const origBtn = document.querySelector('[data-select-method="origami"]');
                    if (!(origBtn instanceof HTMLElement)) return { exists: false };
                    origBtn.click();
                    const card = document.querySelector('#bt-shape-shifter-paper');
                    const visible = Boolean(card && !card.classList.contains('kp-hidden'));
                    const coneBtn = card?.querySelector('[data-shape-paper="paper_cone"]');
                    const flatBtn = card?.querySelector('[data-shape-paper="paper_flat"]');
                    if (coneBtn instanceof HTMLElement) coneBtn.click();
                    const conePressed = coneBtn?.getAttribute('aria-pressed');
                    if (flatBtn instanceof HTMLElement) flatBtn.click();
                    const flatPressed = flatBtn?.getAttribute('aria-pressed');
                    const v60Btn = document.querySelector('[data-select-method="v60"]');
                    if (v60Btn instanceof HTMLElement) v60Btn.click();
                    return {
                      exists: true,
                      visible,
                      conePressed,
                      flatPressed,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const sh = shapeRes?.result?.value;
              if (!sh?.exists || !sh.visible || sh.conePressed !== "true" || sh.flatPressed !== "true") {
                hardFailures.push(
                  `[${s12Tag}] Origami #bt-shape-shifter-paper failed (exists=${sh?.exists}, visible=${sh?.visible}, cone=${sh?.conePressed}, flat=${sh?.flatPressed}).`,
                );
              }
            }

            const gearSelectRes = await cdp.send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const toggleAll = document.querySelector('[data-screen="gear"] [data-toggle-all-methods="1"]');
                  if (toggleAll instanceof HTMLElement && toggleAll.getAttribute('aria-expanded') === 'false') {
                    toggleAll.click();
                  }
                  const tile = document.querySelector('[data-select-method="xbloom"]');
                  if (!(tile instanceof HTMLElement)) return { selected: false };
                  tile.scrollIntoView({ block: 'center', behavior: 'instant' });
                  tile.click();
                  return { selected: true };
                })()`,
                returnByValue: true,
              },
              18000,
            );
            await sleep(220);

            if (vp.name !== "landscape-844") {
              const inspRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const toggle = document.querySelector('#bt-xbloom-inspector-toggle');
                    if (toggle instanceof HTMLElement && toggle.getAttribute('aria-expanded') !== 'true') {
                      toggle.scrollIntoView({ block: 'center', behavior: 'instant' });
                      toggle.click();
                    }
                    const cockpit = document.querySelector('.bt-xbloom-cockpit');
                    const hexEl = document.querySelector('[data-xb-ndef-hex]');
                    return {
                      cockpitVisible: Boolean(cockpit && !cockpit.classList.contains('kp-hidden')),
                      ndefHexRemoved: hexEl === null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              await sleep(160);
              const gearXbRes = await cdp.send(
                "Runtime.evaluate",
                { expression: buildGeometryProbeExpression("gear-xbloom"), returnByValue: true },
                18000,
              );
              const gearXb = gearXbRes?.result?.value ?? null;
              const inspInfo = inspRes?.result?.value;
              const gxTag = `${vp.name} (${vp.width}x${vp.height}) #/gear [Sprint 11 xBloom Cockpit]`;
              if (gearXb) results.push({ vp: vp.name, ...gearXb });
              if (!gearSelectRes?.result?.value?.selected || !inspInfo?.cockpitVisible) {
                hardFailures.push(`[${gxTag}] Selecting [data-select-method="xbloom"] did not show .bt-xbloom-cockpit.`);
              }
              if (inspInfo?.ndefHexRemoved !== true) {
                hardFailures.push(`[${gxTag}] BT-208 violation: phone NFC NDEF Hex Inspector ([data-xb-ndef-hex]) must be removed from xBloom Cockpit.`);
              }
              if (gearXb && gearXb.horizontalOverflowPx > 1) {
                hardFailures.push(`[${gxTag}] Horizontal overflow: +${gearXb.horizontalOverflowPx}px`);
              }

              // BT-139: Real multi-keystroke typing gate on #bt-xb-temp-0 ("9" then "2" + blur -> "92", NOT "40" or focus loss!)
              if (vp.name === "mobile-390" || vp.name === "laptop-1280") {
                const prepTempRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const el = document.querySelector('#bt-xb-temp-0');
                      if (!(el instanceof HTMLInputElement)) return { ok: false };
                      el.scrollIntoView({ block: 'center', behavior: 'instant' });
                      el.focus();
                      el.value = '';
                      el.dispatchEvent(new Event('input', { bubbles: true }));
                      return { ok: true, focusedId: document.activeElement?.id || null };
                    })()`,
                    returnByValue: true,
                  },
                  18000,
                );
                await sleep(50);
                if (!prepTempRes?.result?.value?.ok) {
                  hardFailures.push(`[${gxTag} BT-139] Missing #bt-xb-temp-0 stage temperature input.`);
                } else {
                  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "9", code: "Digit9", text: "9" });
                  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "9", code: "Digit9" });
                  await sleep(60);
                  const midCheckRes = await cdp.send(
                    "Runtime.evaluate",
                    {
                      expression: `(() => {
                        const el = document.querySelector('#bt-xb-temp-0');
                        return {
                          activeId: document.activeElement?.id || null,
                          midVal: el instanceof HTMLInputElement ? el.value : null,
                        };
                      })()`,
                      returnByValue: true,
                    },
                    18000,
                  );
                  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "2", code: "Digit2", text: "2" });
                  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "2", code: "Digit2" });
                  await sleep(60);
                  const finalTempRes = await cdp.send(
                    "Runtime.evaluate",
                    {
                      expression: `(() => {
                        const el = document.querySelector('#bt-xb-temp-0');
                        if (el instanceof HTMLInputElement) el.blur();
                        return {
                          finalVal: el instanceof HTMLInputElement ? el.value : null,
                        };
                      })()`,
                      returnByValue: true,
                    },
                    18000,
                  );
                  await sleep(80);
                  const mid = midCheckRes?.result?.value;
                  const fin = finalTempRes?.result?.value;
                  results.push({ vp: vp.name, route: "gear-xbloom-bt139", bt139: { ...mid, ...fin } });
                  if (mid?.activeId !== "bt-xb-temp-0") {
                    hardFailures.push(
                      `[${gxTag} BT-139] #bt-xb-temp-0 lost focus or was torn down after first keystroke "9" (activeElement=${mid?.activeId}, midVal="${mid?.midVal}").`,
                    );
                  }
                  if (fin?.finalVal !== "92") {
                    hardFailures.push(
                      `[${gxTag} BT-139] Multi-keystroke typing "9" + "2" into #bt-xb-temp-0 produced "${fin?.finalVal}" instead of "92" (midVal="${mid?.midVal}").`,
                    );
                  }
                }
              }

              if (vp.name === "mobile-390") {
                await cdp.send("Emulation.setDeviceMetricsOverride", {
                  width: 390,
                  height: 460,
                  deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
                  mobile: true,
                });
                await sleep(120);
                await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const el =
                        document.querySelector('#bt-xbloom-bind-uid-input') ||
                        document.querySelector('#bt-xb-temp-0') ||
                        document.querySelector('[data-xb-cockpit] input, .bt-xb-cockpit input');
                      if (el instanceof HTMLElement) {
                        el.scrollIntoView({ block: 'center', behavior: 'instant' });
                        el.focus();
                        window.dispatchEvent(new Event('resize'));
                      }
                    })()`,
                  },
                  18000,
                );
                await sleep(260);
                const gxKbRes = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `(() => {
                      const active = document.activeElement;
                      if (!(active instanceof HTMLInputElement)) return { activeTag: active ? active.tagName : null };
                      const ir = active.getBoundingClientRect();
                      const fontPx = Math.round(Number.parseFloat(getComputedStyle(active).fontSize) * 10) / 10;
                      const nav = document.querySelector('.bt-nav');
                      const ns = nav ? getComputedStyle(nav) : null;
                      const nr = nav ? nav.getBoundingClientRect() : null;
                      const navHidden = !nav || ns.display === 'none' || ns.visibility === 'hidden' || !nr || nr.height <= 1 || nr.top >= 458;
                      const lbl = active.id ? document.querySelector('label[for="' + active.id + '"]') : null;
                      const lr = lbl ? lbl.getBoundingClientRect() : null;
                      active.blur();
                      // Collapse xBloom bar & restore manual tab cleanly so subsequent #/entry fold audits start in clean default state
                      const xbBar = document.querySelector('#bt-entry-xbloom-bar');
                      if (xbBar instanceof HTMLElement && xbBar.getAttribute('aria-expanded') === 'true') {
                        xbBar.click();
                      }
                      const manualTab = document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]');
                      if (manualTab instanceof HTMLElement && manualTab.getAttribute('aria-pressed') !== 'true') {
                        manualTab.click();
                      }
                      return {
                        activeTag: 'INPUT',
                        id: '#' + active.id,
                        fontPx,
                        navHidden,
                        inputTop: Math.round(ir.top),
                        inputBottom: Math.round(ir.bottom),
                        labelVisible: Boolean(lr && lr.width > 1 && lr.height > 1),
                        labelTop: lr ? Math.round(lr.top) : null,
                        labelBottom: lr ? Math.round(lr.bottom) : null,
                      };
                    })()`,
                    returnByValue: true,
                  },
                  18000,
                );
                const gxKb = gxKbRes?.result?.value;
                results.push({ vp: "mobile-390", route: "gear-kb-xbloom", labKeyboard: gxKb });
                const gxKbTag = "mobile-390 (390x460 KB) #/gear-xbloom";
                if (!gxKb || gxKb.activeTag !== "INPUT") {
                  hardFailures.push(`[${gxKbTag}] Could not focus xBloom cockpit input.`);
                } else {
                  const targetLabel = gxKb.id || "xBloom input";
                  if (gxKb.fontPx < 15.9) hardFailures.push(`[${gxKbTag}] ${targetLabel} fontPx=${gxKb.fontPx} < 16px.`);
                  if (!gxKb.navHidden) hardFailures.push(`[${gxKbTag}] .bt-nav not hidden during keyboard focus.`);
                  if (gxKb.inputTop < 46 || gxKb.inputBottom > 452) {
                    hardFailures.push(`[${gxKbTag}] ${targetLabel} outside 46..452px (${gxKb.inputTop}..${gxKb.inputBottom}).`);
                  }
                }
                await cdp.send("Emulation.setDeviceMetricsOverride", {
                  width: vp.width,
                  height: vp.height,
                  deviceScaleFactor: SOFTWARE_GL ? 1 : vp.dpr,
                  mobile: vp.mobile,
                });
                await sleep(100);
              }
            }

            // 3. #/brew with xBloom Studio selected across 360, 390, 844x390, 1280 + BT-088 Start Pour above nav on 390x844!
            await cdp.send("Page.navigate", { url: `${BASE_URL}#/brew` });
            await sleep(SOFTWARE_GL ? 700 : 380);
            const brewXbRes = await cdp.send(
              "Runtime.evaluate",
              { expression: buildGeometryProbeExpression("brew-xbloom"), returnByValue: true },
              18000,
            );
            const brewXb = brewXbRes?.result?.value ?? null;
            const bxTag = `${vp.name} (${vp.width}x${vp.height}) #/brew [Sprint 11 3D xBloom Studio]`;
            if (brewXb) {
              results.push({ vp: vp.name, ...brewXb });
              if (brewXb.horizontalOverflowPx > 1) {
                hardFailures.push(`[${bxTag}] Horizontal overflow: +${brewXb.horizontalOverflowPx}px`);
              }
              if (brewXb.stage && (!brewXb.stage.hasCanvas || brewXb.stage.canvasW < 100 || brewXb.stage.canvasH < 100)) {
                hardFailures.push(`[${bxTag}] Missing or collapsed 3D WebGL canvas (${brewXb.stage.canvasW}x${brewXb.stage.canvasH}).`);
              }
            }

            if (vp.name === "mobile-390") {
              const bt088Res = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    window.scrollTo(0, 0);
                    const btn = document.querySelector('[data-screen="brew"] [data-timer-toggle]');
                    const nav = document.querySelector('.bt-nav');
                    const br = btn ? btn.getBoundingClientRect() : null;
                    const nr = nav ? nav.getBoundingClientRect() : null;
                    return {
                      hasStartPour: Boolean(br && br.height > 20),
                      startBottom: br ? Math.round(br.bottom) : null,
                      navTop: nr ? Math.round(nr.top) : null,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const bt088 = bt088Res?.result?.value;
              results.push({ vp: "mobile-390", route: "brew-xbloom-bt088", bt088 });
              if (!bt088?.hasStartPour || bt088.startBottom === null || bt088.navTop === null) {
                hardFailures.push(`[${bxTag} BT-088] Missing Start Pour button ([data-timer-toggle]) or .bt-nav.`);
              } else if (bt088.startBottom > bt088.navTop - 6) {
                hardFailures.push(
                  `[${bxTag} BT-088] Start Pour button clipped or too close to .bt-nav on initial 390x844 load (startBottom=${bt088.startBottom}px > navTop-6=${bt088.navTop - 6}px).`,
                );
              }
            }

            // 4. Sprint 13 (v2.0.0) & BT-153 Interactive Gold Master Checks:
            //    a) BT-153 zero-resize SPA hop #/brew -> #/home canvas & buffer aspect parity
            //    b) Screen-1 #/ zero-scroll spelled-out doors (#bt-home-brew-now, add-bag, shelf, shop)
            //    c) 5-tab .bt-nav + single Topbar Lab IA check on #/shelf + storage tab toggles
            //    d) #/entry 3D-flipping bag above fold on 390x844 + Quick-Add / Photo Scan buttons
            //    e) #/brew Kettle-In-Hand Stall Rescue (#bt-brew-stall-rescue) + BT-088 preserved
            //    f) #/shop Frame-1 Milk & Shots chips visible without expanding drawers
            //    g) Unified Taste (#/cupping) 3-mode switcher & inline Save Taste & Apply Fix CTA
            if (vp.name === "mobile-390" || vp.name === "laptop-1280") {
              const s13Tag = `${vp.name} (${vp.width}x${vp.height}) [Sprint 13 v2.0.0]`;

              // 4a + 4b: Direct SPA hop #/brew -> #/home with ZERO window.resize fired!
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/home';" },
                18000,
              );
              await sleep(SOFTWARE_GL ? 600 : 320);
              const bt153HopRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const host = document.querySelector('.bt-home-stage__canvas');
                    const canvas = host ? host.querySelector('canvas') : null;
                    const hr = host ? host.getBoundingClientRect() : null;
                    const cr = canvas ? canvas.getBoundingClientRect() : null;
                    const vw = window.innerWidth;
                    const vh = window.innerHeight;
                    const scrollH = Math.round(document.documentElement.scrollHeight);
                    const doorIds = ['bt-home-brew-now', 'bt-home-change-gear', 'bt-home-add-bag', 'bt-home-open-shelf', 'bt-home-open-shop'];
                    const missingDoors = [];
                    const offscreenDoors = [];
                    for (const id of doorIds) {
                      const el = document.getElementById(id);
                      if (!el) { missingDoors.push(id); continue; }
                      const r = el.getBoundingClientRect();
                      if (r.width < 20 || r.height < 28) missingDoors.push(id + '(collapsed)');
                      if (r.bottom > vh + 3 || r.right > vw + 2) {
                        offscreenDoors.push(id + '(b=' + Math.round(r.bottom) + '>' + vh + ')');
                      }
                    }
                    return {
                      status: host?.dataset?.stageStatus ?? null,
                      hostW: hr ? Math.round(hr.width) : 0,
                      hostH: hr ? Math.round(hr.height) : 0,
                      canvasW: cr ? Math.round(cr.width) : 0,
                      canvasH: cr ? Math.round(cr.height) : 0,
                      bufW: canvas ? canvas.width : 0,
                      bufH: canvas ? canvas.height : 0,
                      scrollH,
                      vh,
                      missingDoors,
                      offscreenDoors,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const hop = bt153HopRes?.result?.value;
              results.push({ vp: vp.name, route: "s13-bt153-home-hop", s13HomeHop: hop });
              if (!hop || hop.hostW < 100 || hop.hostH < 120 || hop.bufW <= 0 || hop.bufH <= 0) {
                hardFailures.push(
                  `[${s13Tag} BT-153] #/brew -> #/home hop missing live 3D canvas (host=${hop?.hostW}x${hop?.hostH}, buf=${hop?.bufW}x${hop?.bufH}, status=${hop?.status}).`,
                );
              } else {
                const hAspect = hop.hostW / hop.hostH;
                const bAspect = hop.bufW / hop.bufH;
                const diff = Math.abs(bAspect - hAspect);
                if (Math.abs(hop.canvasW - hop.hostW) > 3 || Math.abs(hop.canvasH - hop.hostH) > 3 || diff > 0.1) {
                  hardFailures.push(
                    `[${s13Tag} BT-153] #/brew -> #/home hop canvas aspect/size drifted without window.resize (host=${hop.hostW}x${hop.hostH}, css=${hop.canvasW}x${hop.canvasH}, buf=${hop.bufW}x${hop.bufH}, diff=${diff.toFixed(3)}).`,
                  );
                }
              }
              if (hop?.missingDoors?.length > 0) {
                hardFailures.push(`[${s13Tag}] Screen-1 #/ missing/collapsed door(s): ${hop.missingDoors.join(", ")}`);
              }
              if (hop?.offscreenDoors?.length > 0) {
                hardFailures.push(`[${s13Tag}] Screen-1 #/ door(s) pushed below fold: ${hop.offscreenDoors.join(", ")}`);
              }
              if (hop && hop.scrollH > hop.vh + 3) {
                hardFailures.push(`[${s13Tag}] Screen-1 #/ vertical scroll overflow: ${hop.scrollH}px > ${hop.vh}px`);
              }

              // 4c: 5-tab .bt-nav + single Topbar Lab & #/shelf visual cards
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/shelf';" },
                18000,
              );
              await sleep(220);
              const shelfAuditRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const navBtns = [...document.querySelectorAll('.bt-nav [data-nav-route]')];
                    const navRoutes = navBtns.map((b) => b.getAttribute('data-nav-route'));
                    const labBtn = document.querySelector('.bt-topbar [data-open-lab]');
                    const shelfTabs = [...document.querySelectorAll('[data-screen="shelf"] [data-shelf-tab]')];
                    const freezerTab = document.querySelector('[data-screen="shelf"] [data-shelf-tab="freezer"]');
                    if (freezerTab instanceof HTMLElement) freezerTab.click();
                    const freezerSelected = freezerTab?.getAttribute('aria-selected');
                    const activeTab = document.querySelector('[data-screen="shelf"] [data-shelf-tab="active"]');
                    if (activeTab instanceof HTMLElement) activeTab.click();
                    // Verify zero horizontal ellipsis clipping on visible #/shelf bag pouch titles & roaster stamps
                    const ellipsisClips = [
                      ...document.querySelectorAll('[data-screen="shelf"] .bt-shelf-bag-card__name, [data-screen="shelf"] .bt-pouch-roaster'),
                    ]
                      .filter((el) => {
                        const r = el.getBoundingClientRect();
                        if (r.width <= 1 || r.height <= 1) return false;
                        const st = getComputedStyle(el);
                        return st.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2;
                      })
                      .map((el) => (el.textContent || '').trim().slice(0, 32));
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    return {
                      navCount: navBtns.length,
                      navRoutes,
                      hasTopbarLab: Boolean(labBtn),
                      shelfTabCount: shelfTabs.length,
                      freezerSelected,
                      ellipsisClips,
                      overflowPx,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const sa = shelfAuditRes?.result?.value;
              results.push({ vp: vp.name, route: "s13-shelf-ia", s13Shelf: sa });
              if (!sa || sa.navCount !== 5 || sa.navRoutes.includes("lab") || !sa.hasTopbarLab) {
                hardFailures.push(
                  `[${s13Tag}] Expected 5-tab .bt-nav (no duplicate Lab) + Topbar Lab; got navCount=${sa?.navCount}, routes=[${sa?.navRoutes?.join(",")}], topbarLab=${sa?.hasTopbarLab}.`,
                );
              }
              if ((sa?.shelfTabCount ?? 0) < 3 || sa?.freezerSelected !== "true" || (sa?.overflowPx ?? 0) > 1) {
                hardFailures.push(
                  `[${s13Tag}] #/shelf storage tabs/overflow failed (tabs=${sa?.shelfTabCount}, freezerSelected=${sa?.freezerSelected}, overflow=${sa?.overflowPx}px).`,
                );
              }
              if (sa?.ellipsisClips?.length > 0) {
                hardFailures.push(
                  `[${s13Tag}] #/shelf pouch ellipsis clipping: ${sa.ellipsisClips.join(", ")}`,
                );
              }

              // 4d: #/entry 3D-flipping bag above fold on 390x844 + Quick-Add + Photo Scan controls
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/entry';" },
                18000,
              );
              await sleep(220);
              const entryS13Res = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    window.scrollTo(0, 0);
                    const manualTab = document.querySelector('[data-screen="entry"] [data-entry-tab="manual"]');
                    if (manualTab instanceof HTMLElement) manualTab.click();
                    const bagStage = document.querySelector('[data-screen="entry"] .bt-bag-flip-stage, [data-screen="entry"] [data-bag-preview="1"]');
                    const br = bagStage ? bagStage.getBoundingClientRect() : null;
                    const quickBrew = document.getElementById('bt-entry-quick-brew');
                    const quickSave = document.getElementById('bt-entry-quick-save');
                    const photoBtn = document.getElementById('bt-entry-photo-btn');
                    const flipBtn = document.getElementById('bt-flip-bag-card');
                    const preview = document.querySelector('[data-screen="entry"] [data-bag-preview="1"]');
                    if (flipBtn instanceof HTMLElement) flipBtn.click();
                    const flippedAfter = preview?.classList.contains('is-flipped') || preview?.getAttribute('data-bag-flipped') === 'true';
                    const backFlipBtn = document.querySelector('[data-screen="entry"] [data-bag-face-back="1"] [data-lab-drawer-btn="1"]');
                    if (backFlipBtn instanceof HTMLElement) backFlipBtn.click();
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    return {
                      hasQuickBrew: Boolean(quickBrew),
                      hasQuickSave: Boolean(quickSave),
                      hasPhotoBtn: Boolean(photoBtn),
                      bagTop: br ? Math.round(br.top) : null,
                      bagHeight: br ? Math.round(br.height) : null,
                      flippedAfter: Boolean(flippedAfter),
                      vh: window.innerHeight,
                      overflowPx,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const es13 = entryS13Res?.result?.value;
              results.push({ vp: vp.name, route: "s13-entry-3d-bag", s13Entry: es13 });
              if (!es13?.hasQuickBrew || !es13?.hasQuickSave || !es13?.hasPhotoBtn || !es13?.flippedAfter) {
                hardFailures.push(
                  `[${s13Tag}] #/entry Sprint 13 controls failed (quickBrew=${es13?.hasQuickBrew}, quickSave=${es13?.hasQuickSave}, photoBtn=${es13?.hasPhotoBtn}, flipped=${es13?.flippedAfter}).`,
                );
              }
              if (vp.name === "mobile-390" && (es13?.bagTop === null || es13.bagTop >= es13.vh || (es13.bagHeight ?? 0) < 80)) {
                hardFailures.push(
                  `[${s13Tag}] #/entry 3D bag stage not visible above the fold on 390x844 (top=${es13?.bagTop}, h=${es13?.bagHeight}, vh=${es13?.vh}).`,
                );
              }
              if ((es13?.overflowPx ?? 0) > 1) {
                hardFailures.push(`[${s13Tag}] #/entry 3D flip horizontal overflow: +${es13.overflowPx}px`);
              }

              // 4e: #/brew Kettle-In-Hand Stall Rescue toggle + BT-160 contrast >= 4.5:1 + BT-162 zero top toast!
              // BT-183: #bt-brew-stall-rescue is intentionally hidden on automated machines (xbloom/drip/fellow_aiden),
              // so switch cleanly back to manual V60 before exercising Stall Rescue on #/brew.
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/gear';" },
                18000,
              );
              for (let w = 0; w < 20; w += 1) {
                await sleep(80);
                const rdy = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `Boolean(document.querySelector('[data-screen="gear"]:not([hidden]) [data-method-grid]'))`,
                    returnByValue: true,
                  },
                  12000,
                );
                if (rdy?.result?.value === true) break;
              }
              await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const allCat = document.querySelector('[data-screen="gear"] [data-method-cat="all"]');
                    if (allCat instanceof HTMLElement && allCat.getAttribute('aria-pressed') !== 'true') allCat.click();
                    const toggleAll = document.querySelector('[data-screen="gear"] [data-toggle-all-methods="1"]');
                    if (toggleAll instanceof HTMLElement && !toggleAll.classList.contains('kp-hidden') && toggleAll.getAttribute('aria-expanded') !== 'true') {
                      toggleAll.click();
                    }
                    const v60Btn = document.querySelector('[data-screen="gear"] [data-select-method="v60"]');
                    if (v60Btn instanceof HTMLElement) v60Btn.click();
                  })()`,
                },
                18000,
              );
              await sleep(160);
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/brew';" },
                18000,
              );
              for (let w = 0; w < 20; w += 1) {
                await sleep(80);
                const rdy = await cdp.send(
                  "Runtime.evaluate",
                  {
                    expression: `Boolean(document.querySelector('[data-screen="brew"]:not([hidden]) #bt-brew-stall-rescue:not(.kp-hidden)'))`,
                    returnByValue: true,
                  },
                  12000,
                );
                if (rdy?.result?.value === true) break;
              }
              const stallRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const btn = document.getElementById('bt-brew-stall-rescue');
                    if (!(btn instanceof HTMLElement) || btn.classList.contains('kp-hidden')) {
                      return { exists: Boolean(btn), visible: false };
                    }
                    const parseRgb = (str) => {
                      const m = (str || '').match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)/i);
                      if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] !== undefined ? Number(m[4]) : 1 };
                      const s = (str || '').match(/color\\(\\s*srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\s*\\)/i);
                      if (s) return { r: Number(s[1]) * 255, g: Number(s[2]) * 255, b: Number(s[3]) * 255, a: s[4] !== undefined ? Number(s[4]) : 1 };
                      return null;
                    };
                    const relLum = (c) => {
                      const ch = (v) => {
                        const x = Math.max(0, Math.min(255, v)) / 255;
                        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
                      };
                      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
                    };
                    btn.click();
                    const banner = document.querySelector('[data-screen="brew"] [data-brew-stall-banner="1"]');
                    const bannerVisible = Boolean(banner && !banner.classList.contains('kp-hidden') && (banner.textContent || '').trim().length > 15);
                    const pressed = btn.getAttribute('aria-pressed');
                    const st = getComputedStyle(btn);
                    const fg = parseRgb(st.color);
                    const bg = parseRgb(st.backgroundColor);
                    let activeContrast = null;
                    if (fg && bg && bg.a > 0.1) {
                      const l1 = relLum(fg);
                      const l2 = relLum(bg);
                      activeContrast = Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
                    }
                    const toastEl = document.querySelector('.bt-toast:not(.kp-hidden)');
                    const toastVisible = Boolean(toastEl && toastEl.getBoundingClientRect().height > 1);
                    const camAutoBtn = document.querySelector('[data-screen="brew"] [data-cam-preset="auto"]');
                    const camOverlayCount = document.querySelectorAll('[data-screen="brew"] .bt-stage-cam-overlay [data-cam-preset]').length;
                    const camAutoPressed = camAutoBtn ? camAutoBtn.getAttribute('aria-pressed') === 'true' : false;
                    // BT-176: If #bt-brew-step-scrubber is mounted, exercise Step 1 -> Step 2 interactive preview cleanly
                    const scrubber = document.getElementById('bt-brew-step-scrubber');
                    let scrubberOk = true;
                    if (scrubber) {
                      const stepBtns = [...scrubber.querySelectorAll('button')];
                      if (stepBtns.length >= 2) {
                        stepBtns[0].click();
                        const p0 = stepBtns[0].getAttribute('aria-pressed') === 'true';
                        stepBtns[1].click();
                        const p1 = stepBtns[1].getAttribute('aria-pressed') === 'true';
                        stepBtns[1].click();
                        scrubberOk = p0 && p1;
                      }
                    }
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    btn.click();
                    const bannerClosed = Boolean(banner && banner.classList.contains('kp-hidden'));
                    return {
                      exists: true,
                      pressed,
                      activeContrast,
                      toastVisible,
                      camOverlayCount,
                      camAutoPressed,
                      scrubberPresent: Boolean(scrubber),
                      scrubberOk,
                      bannerVisible,
                      bannerClosed,
                      overflowPx,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const st13 = stallRes?.result?.value;
              results.push({ vp: vp.name, route: "s13-brew-stall-rescue", s13Stall: st13 });
              if (!st13?.exists || !st13.bannerVisible || !st13.bannerClosed || (st13.overflowPx ?? 0) > 1) {
                hardFailures.push(
                  `[${s13Tag}] #/brew Stall Rescue failed (exists=${st13?.exists}, open=${st13?.bannerVisible}, closed=${st13?.bannerClosed}, overflow=${st13?.overflowPx}px).`,
                );
              }
              if ((st13?.camOverlayCount ?? 0) < 4 || !st13?.camAutoPressed) {
                hardFailures.push(
                  `[${s13Tag} BT-164] #/brew in-stage Auto|Top|Side|Scale camera overlay missing or Auto not active by default (count=${st13?.camOverlayCount}, autoPressed=${st13?.camAutoPressed}).`,
                );
              }
              if (st13?.scrubberPresent && !st13?.scrubberOk) {
                hardFailures.push(
                  `[${s13Tag} BT-176] #bt-brew-step-scrubber interactive step preview buttons failed to toggle aria-pressed.`,
                );
              }
              if (st13?.activeContrast !== null && st13?.activeContrast < 4.5) {
                hardFailures.push(
                  `[${s13Tag} BT-160] #bt-brew-stall-rescue[aria-pressed="true"] WCAG contrast ${st13.activeContrast}:1 < 4.5:1 (white-on-white active state regression!).`,
                );
              }
              if (st13?.toastVisible) {
                hardFailures.push(
                  `[${s13Tag} BT-162] #bt-brew-stall-rescue emitted a top .bt-toast banner covering #/brew's 3D stage plaque!`,
                );
              }

              // 4h: BT-159 Settings Drawer Bluetooth & Smart Gear Hub check
              const bleHubRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const openBtn = document.querySelector('[data-open-settings]');
                    if (openBtn instanceof HTMLElement) openBtn.click();
                    const hub = document.getElementById('bt-settings-ble-hub');
                    const xb = document.getElementById('bt-settings-ble-xbloom');
                    const sc = document.getElementById('bt-settings-ble-scale');
                    const df = document.getElementById('bt-settings-ble-difluid');
                    const ok = Boolean(hub && xb && sc && df && xb.getBoundingClientRect().height >= 43.5);
                    const closeBtn = document.querySelector('[data-close-settings]');
                    if (closeBtn instanceof HTMLElement) closeBtn.click();
                    return { ok, hasHub: Boolean(hub), hasXbloom: Boolean(xb), hasScale: Boolean(sc), hasDifluid: Boolean(df) };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const bh = bleHubRes?.result?.value;
              if (!bh?.ok) {
                hardFailures.push(
                  `[${s13Tag} BT-159] Settings Bluetooth & Smart Gear hub missing or < 44px (hub=${bh?.hasHub}, xb=${bh?.hasXbloom}, scale=${bh?.hasScale}, r2=${bh?.hasDifluid}).`,
                );
              }

              // 4i: Sprint 14 #/gear Philips 5500 LatteGo 20-Drink Cockpit check
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/gear';" },
                18000,
              );
              await sleep(240);
              const philipsRes = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const toggleAll = document.querySelector('[data-screen="gear"] [data-toggle-all-methods="1"]');
                    if (toggleAll instanceof HTMLElement && toggleAll.getAttribute('aria-expanded') === 'false') {
                      toggleAll.click();
                    }
                    const tile = document.querySelector('[data-screen="gear"] [data-select-method="philips5500"]');
                    if (tile instanceof HTMLElement) tile.click();
                    const cockpit = document.querySelector('[data-screen="gear"] .bt-philips-cockpit');
                    const visible = Boolean(cockpit && !cockpit.classList.contains('kp-hidden') && cockpit.getBoundingClientRect().height > 120);
                    let drinkCount = 0;
                    if (cockpit) {
                      for (const grp of ['black', 'milk', 'iced']) {
                        const tab = cockpit.querySelector('[data-ph-group="' + grp + '"]');
                        if (tab instanceof HTMLElement) tab.click();
                        drinkCount += cockpit.querySelectorAll('[data-ph-drink]').length;
                      }
                      const firstTab = cockpit.querySelector('[data-ph-group="black"]');
                      if (firstTab instanceof HTMLElement) firstTab.click();
                    }
                    const hasMatch = Boolean(cockpit?.querySelector('#bt-philips-match-bean'));
                    const hasHopper = Boolean(cockpit?.querySelector('#bt-philips-hopper-finer') && cockpit?.querySelector('#bt-philips-hopper-coarser'));
                    const nativeSelects = cockpit ? cockpit.querySelectorAll('select').length : 0;
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const v60Tile = document.querySelector('[data-screen="gear"] [data-select-method="v60"]');
                    if (v60Tile instanceof HTMLElement) v60Tile.click();
                    return { visible, drinkCount, hasMatch, hasHopper, nativeSelects, overflowPx };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const ph14 = philipsRes?.result?.value;
              results.push({ vp: vp.name, route: "s14-gear-philips5500", s14Philips: ph14 });
              if (!ph14?.visible || ph14.drinkCount !== 20 || !ph14.hasMatch || !ph14.hasHopper || ph14.nativeSelects > 0 || (ph14.overflowPx ?? 0) > 1) {
                hardFailures.push(
                  `[${s13Tag} S14 Philips 5500] Cockpit check failed (visible=${ph14?.visible}, drinks=${ph14?.drinkCount}, match=${ph14?.hasMatch}, hopper=${ph14?.hasHopper}, selects=${ph14?.nativeSelects}, overflow=${ph14?.overflowPx}px).`,
                );
              }

              // 4f: #/shop Frame-1 Milk & Shots chips visible without opening extras drawer + BT-175 Cold Brew hides Serve Temp
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/shop';" },
                18000,
              );
              await sleep(220);
              const shopS13Res = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const milkWrap = document.querySelector('[data-screen="shop"] [data-shop-frame1-milk-wrap="1"]');
                    const shotsWrap = document.querySelector('[data-screen="shop"] [data-shop-frame1-shots-wrap="1"]');
                    const oatBtn = milkWrap?.querySelector('[data-shop-milk="Oat"]');
                    const mr = milkWrap ? milkWrap.getBoundingClientRect() : null;
                    const sr = shotsWrap ? shotsWrap.getBoundingClientRect() : null;
                    const or = oatBtn ? oatBtn.getBoundingClientRect() : null;
                    // BT-175: Selecting Cold Brew MUST hide Serve Temp ([data-shop-servetemp-wrap="1"])
                    const cbBtn = document.querySelector('[data-screen="shop"] [data-shop-drink="Cold Brew"]');
                    let coldBrewHidesServeTemp = true;
                    if (cbBtn instanceof HTMLElement) {
                      cbBtn.click();
                      const stWrap = document.querySelector('[data-screen="shop"] [data-shop-servetemp-wrap="1"]');
                      coldBrewHidesServeTemp = Boolean(
                        !stWrap ||
                          stWrap.classList.contains('kp-hidden') ||
                          stWrap.getBoundingClientRect().height <= 1,
                      );
                      const latteBtn = document.querySelector('[data-screen="shop"] [data-shop-drink="Latte"]');
                      if (latteBtn instanceof HTMLElement) latteBtn.click();
                    }
                    return {
                      milkVisible: Boolean(mr && mr.height > 20 && !milkWrap.classList.contains('kp-hidden')),
                      shotsVisible: Boolean(sr && sr.height > 20 && !shotsWrap.classList.contains('kp-hidden')),
                      oatVisible: Boolean(or && or.height >= 24),
                      coldBrewHidesServeTemp,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const sh13 = shopS13Res?.result?.value;
              results.push({ vp: vp.name, route: "s13-shop-frame1-milk", s13Shop: sh13 });
              if (!sh13?.milkVisible || !sh13?.shotsVisible || !sh13?.oatVisible) {
                hardFailures.push(
                  `[${s13Tag}] #/shop Frame-1 Milk/Shots chips missing or hidden (milk=${sh13?.milkVisible}, shots=${sh13?.shotsVisible}, oat=${sh13?.oatVisible}).`,
                );
              }
              if (sh13 && sh13.coldBrewHidesServeTemp === false) {
                hardFailures.push(
                  `[${s13Tag} BT-175] #/shop Cold Brew still displays Hot Serve Temp selector ([data-shop-servetemp-wrap="1"]).`,
                );
              }

              // 4g: Unified Taste (#/cupping) 3-mode switcher & inline Save Taste & Apply Fix CTA
              await cdp.send(
                "Runtime.evaluate",
                { expression: "window.location.hash = '#/cupping';" },
                18000,
              );
              await sleep(220);
              const tasteS13Res = await cdp.send(
                "Runtime.evaluate",
                {
                  expression: `(() => {
                    const modes = [...document.querySelectorAll('[data-screen="cupping"] [data-cup-mode]')].map((b) => b.getAttribute('data-cup-mode'));
                    const sourBtn = document.querySelector('[data-screen="cupping"] [data-quick-sym="sour"]');
                    if (sourBtn instanceof HTMLElement) sourBtn.click();
                    const fixCard = document.querySelector('[data-screen="cupping"] [data-cup-inline-fix="1"]');
                    const cta = document.getElementById('bt-taste-save-and-fix');
                    const overflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
                    const greatBtn = document.querySelector('[data-screen="cupping"] [data-quick-sym="great"]');
                    if (greatBtn instanceof HTMLElement) greatBtn.click();
                    return {
                      modes,
                      hasFixCard: Boolean(fixCard && (fixCard.textContent || '').trim().length > 10),
                      ctaText: (cta?.textContent || '').replace(/\\s+/g, ' ').trim(),
                      overflowPx,
                    };
                  })()`,
                  returnByValue: true,
                },
                18000,
              );
              const ts13 = tasteS13Res?.result?.value;
              results.push({ vp: vp.name, route: "s13-unified-taste", s13Taste: ts13 });
              if (
                !ts13 ||
                ts13.modes.length < 3 ||
                !ts13.hasFixCard ||
                !ts13.ctaText ||
                (ts13.overflowPx ?? 0) > 1
              ) {
                hardFailures.push(
                  `[${s13Tag}] Unified Taste (#/cupping) failed (modes=[${ts13?.modes?.join(",")}], fixCard=${ts13?.hasFixCard}, cta="${ts13?.ctaText}", overflow=${ts13?.overflowPx}px).`,
                );
              }
            }
          }
        }
        if (!JSON_MODE) {
          console.log(` done (${((Date.now() - vpStarted) / 1000).toFixed(1)}s)`);
        }
      } finally {
        cdp?.close();
        await closePageTarget(port, target.id);
      }
    }

    if (consoleErrors.length > 0) {
      hardFailures.push(`Console errors (${consoleErrors.length}): ${consoleErrors.slice(0, 5).join(" | ")}`);
    }
    if (pageExceptions.length > 0) {
      hardFailures.push(`Uncaught exceptions (${pageExceptions.length}): ${pageExceptions.slice(0, 5).join(" | ")}`);
    }

    const stageSummary = results
      .filter((r) => r.stage)
      .map((r) => ({
        vp: r.vp,
        route: r.route,
        canvas: `${r.stage.canvasW}x${r.stage.canvasH} (${r.stage.viewportHeightPct}% vh)`,
        status: r.stage.status,
        backend: r.stage.backend,
      }));

    const scrollHeightSummary = results
      .filter((r) => (r.vp === "laptop-1280" || r.vp === "mobile-390") && ROUTES.includes(r.route))
      .map((r) => ({
        vp: r.vp,
        route: r.route,
        scrollHeight: r.scrollHeight,
        viewportHeight: r.viewport.vh,
      }));

    if (JSON_MODE) {
      console.log(
        JSON.stringify(
          {
            ok: hardFailures.length === 0,
            url: BASE_URL,
            browser: path.basename(browserPath),
            viewportsChecked: VIEWPORTS.length,
            routesChecked: ROUTES.length,
            checksRun: results.length,
            consoleErrors,
            pageExceptions,
            stageSummary,
            scrollHeightSummary,
            hardFailures,
            flagshipFindings,
          },
          null,
          2,
        ),
      );
    } else {
      console.log(
        `[verify:geometry] Audited ${results.length} (viewport x route) views on ${BASE_URL} via ${path.basename(browserPath)}`,
      );
      console.log("  3D Stage Canvas Telemetry:");
      for (const s of stageSummary) {
        console.log(`    - ${s.vp.padEnd(14)} #/${s.route.padEnd(5)} -> ${s.canvas.padEnd(20)} [${s.status} / ${s.backend}]`);
      }
      console.log("  Vertical Scroll-Height Telemetry (laptop-1280 & mobile-390):");
      for (const sh of scrollHeightSummary) {
        console.log(
          `    - ${sh.vp.padEnd(12)} #/${sh.route.padEnd(8)} -> ${String(sh.scrollHeight).padStart(4)}px (vh=${sh.viewportHeight}px)`,
        );
      }
      for (const hEntry of results.filter((r) => r.homeRhythm)) {
        const hr = hEntry.homeRhythm;
        console.log(
          `  Home Stage Rhythm (${hEntry.vp} #/home): stageH=${hr.stageH}px (target 230..320px), stageToGreetingGap=${hr.gapPx}px (cap <= 40px)`,
        );
      }
      for (const rEntry of results.filter((r) => r.roasterWidth)) {
        const rw = rEntry.roasterWidth;
        console.log(
          `  BT-111 Roaster Input Width (${rEntry.vp} #/entry): #bt-bag-roaster=${rw.roasterW}x${rw.roasterH}px (target >= 180px) badge="${rw.badgeText}"`,
        );
      }
      for (const sEntry of results.filter((r) => r.stickyDeck)) {
        const s = sEntry.stickyDeck;
        console.log(
          `  Sticky Deck Scroll Check (${sEntry.vp} #/gear @scrollY=${s.actualScrollY}): topbarBottom=${s.topbarBottom}px, deckTop=${s.deckTop}px, dialTop=${s.dialTop}px, deckH=${s.deckHeight}px`,
        );
      }
      for (const eEntry of results.filter((r) => r.entryManualDropdowns)) {
        const em = eEntry.entryManualDropdowns;
        const sf = em.startFresh ? `${em.startFresh.w}x${em.startFresh.h}` : "missing";
        const orig = em.dropdowns?.["bt-bag-origin"]?.listRect;
        const reg = em.dropdowns?.["bt-bag-region"]?.listRect;
        console.log(
          `  Entry Dropdown & Start Fresh (${eEntry.vp} #/entry): StartFresh=${sf}, Origin=${orig ? `${orig.w}x${orig.h}` : "err"} (${em.dropdowns?.["bt-bag-origin"]?.optionCount ?? 0} opts), Region=${reg ? `${reg.w}x${reg.h}` : "err"} (${em.dropdowns?.["bt-bag-region"]?.optionCount ?? 0} opts)`,
        );
      }
      for (const mEntry of results.filter((r) => r.roasterModalHit)) {
        const m = mEntry.roasterModalHit;
        console.log(
          `  BT-113 Roaster Modal Hit-Test (${mEntry.vp} #/entry): backdrop=${m?.backdropRect ? `${m.backdropRect.w}x${m.backdropRect.h}` : "missing"} (vp=${m?.vw}x${m?.vh}), dialog=${m?.panelRect ? `${m.panelRect.w}x${m.panelRect.h}` : "missing"}, centerInPanel=${m?.centerInPanel}, flipOverlapHit=${m?.flipHitDesc}`,
        );
      }
      for (const labEntry of results.filter(
        (r) =>
          r.labSvgAudit &&
          (r.vp === "mobile-360" ||
            r.vp === "mobile-390" ||
            r.vp === "landscape-844" ||
            r.vp === "laptop-1280"),
      )) {
        const l = labEntry.labSvgAudit;
        console.log(
          `  Lab SVG Telemetry (${labEntry.vp} #/${labEntry.route}): screen=${l.hasLabScreen}, svgs=${l.visibleSvgCount}/${l.svgCount}, texts=${l.visibleTextCount}, minFontPx=${l.minRenderedFontPx ?? "n/a"}, nanAttrs=${l.nanSvgAttrs.length}, nanDom=${l.nanDomTexts?.length ?? 0}, ellipsis=${l.ellipsisSvgTexts.length}, overlaps=${l.overlappingSvgTexts.length}, markerTextHits=${l.markerTextCollisions?.length ?? 0}, under44=${l.under44LabControls.length}`,
        );
      }
      for (const kbEntry of results.filter((r) => r.labKeyboard)) {
        const k = kbEntry.labKeyboard;
        console.log(
          `  Mobile Keyboard Check (${kbEntry.vp} 390x460 #/${kbEntry.route}): input=${k?.id ?? "missing"}, fontPx=${k?.fontPx ?? "n/a"}, navHidden=${k?.navHidden}, inputY=${k?.inputTop ?? "?"}..${k?.inputBottom ?? "?"}, labelY=${k?.labelVisible ? `${k.labelTop}..${k.labelBottom}` : "none"}`,
        );
      }
      for (const btEntry of results.filter((r) => r.bt088)) {
        const b = btEntry.bt088;
        console.log(
          `  Sprint 11 xBloom BT-088 (${btEntry.vp} #/brew): StartPourBottom=${b?.startBottom ?? "?"}px, navTop=${b?.navTop ?? "?"}px (clearance=${b?.navTop != null && b?.startBottom != null ? b.navTop - b.startBottom : "?"}px, min 6px)`,
        );
      }
      for (const kEntry of results.filter((r) => r.bt139)) {
        const k = kEntry.bt139;
        console.log(
          `  Sprint 11 xBloom BT-139 (${kEntry.vp} #/gear Temp typing): after "9" activeId=${k?.activeId}, midVal="${k?.midVal}", after "2"+blur finalVal="${k?.finalVal}"`,
        );
      }
      for (const sEntry of results.filter((r) => r.s12Brewers)) {
        const b = sEntry.s12Brewers;
        console.log(
          `  Sprint 12 25-Brewer Catalog & BT-143A (${sEntry.vp} #/gear): tiles=${b?.tileCount}, imgsLoaded=${b?.loadedCount}/${b?.tileCount}, grinderName=${b?.grinderNameRect ? `${b.grinderNameRect.w}x${b.grinderNameRect.h}px` : "n/a"}, analogy="${b?.analogyText ?? ""}"`,
        );
      }
      for (const lEntry of results.filter((r) => r.s12Learning)) {
        const l = lEntry.s12Learning;
        console.log(
          `  Sprint 12 Learning Drawer (${lEntry.vp} #/gear): open=${l?.bodyOpen}, terms=${l?.termCount}, geekNote=${l?.geekOpened}, overflow=${l?.overflowPx}px`,
        );
      }
      for (const pEntry of results.filter((r) => r.s12Pulses)) {
        const p = pEntry.s12Pulses;
        console.log(
          `  Sprint 12 Custom Pulses (${pEntry.vp} #/gear): open=${p?.bodyOpen}, rows=${p?.rowsBefore}->${p?.rowsAfterAdd}, applyActive=${p?.activeAfterApply}, resetCleared=${!p?.activeAfterReset}, overflow=${p?.overflowPx}px`,
        );
      }
      for (const hEntry of results.filter((r) => r.s13HomeHop)) {
        const h = hEntry.s13HomeHop;
        console.log(
          `  Sprint 13 BT-153 #/brew->#/home Hop (${hEntry.vp}): host=${h?.hostW}x${h?.hostH}, css=${h?.canvasW}x${h?.canvasH}, buf=${h?.bufW}x${h?.bufH}, scrollH=${h?.scrollH}/${h?.vh}px, missingDoors=${h?.missingDoors?.length ?? 0}`,
        );
      }
      for (const shEntry of results.filter((r) => r.s13Shelf)) {
        const s = shEntry.s13Shelf;
        console.log(
          `  Sprint 13 5-Tab IA & #/shelf (${shEntry.vp}): navCount=${s?.navCount} [${s?.navRoutes?.join(",")}], topbarLab=${s?.hasTopbarLab}, shelfTabs=${s?.shelfTabCount}, overflow=${s?.overflowPx}px`,
        );
      }
      for (const eEntry of results.filter((r) => r.s13Entry)) {
        const e = eEntry.s13Entry;
        console.log(
          `  Sprint 13 #/entry 3D Bag & Quick-Add (${eEntry.vp}): bagTop=${e?.bagTop}px (h=${e?.bagHeight}px, vh=${e?.vh}px), flipped=${e?.flippedAfter}, photoBtn=${e?.hasPhotoBtn}, quickBrew=${e?.hasQuickBrew}`,
        );
      }
      for (const stEntry of results.filter((r) => r.s13Stall)) {
        const s = stEntry.s13Stall;
        console.log(
          `  Sprint 13/14 #/brew Stall Rescue (${stEntry.vp}): exists=${s?.exists}, open=${s?.bannerVisible}, closed=${s?.bannerClosed}, contrast=${s?.activeContrast ?? "n/a"}:1, toast=${s?.toastVisible}, overflow=${s?.overflowPx}px`,
        );
      }
      for (const phEntry of results.filter((r) => r.s14Philips)) {
        const p = phEntry.s14Philips;
        console.log(
          `  Sprint 14 Philips 5500 Cockpit (${phEntry.vp} #/gear): visible=${p?.visible}, drinks=${p?.drinkCount}/20, match=${p?.hasMatch}, hopper=${p?.hasHopper}, selects=${p?.nativeSelects}, overflow=${p?.overflowPx}px`,
        );
      }
      for (const sfEntry of results.filter((r) => r.s13Shop)) {
        const s = sfEntry.s13Shop;
        console.log(
          `  Sprint 13 #/shop Frame-1 Milk & Shots (${sfEntry.vp}): milk=${s?.milkVisible}, shots=${s?.shotsVisible}, oat=${s?.oatVisible}`,
        );
      }
      for (const tsEntry of results.filter((r) => r.s13Taste)) {
        const t = tsEntry.s13Taste;
        console.log(
          `  Sprint 13 Unified Taste (${tsEntry.vp}): modes=[${t?.modes?.join(",")}], fixCard=${t?.hasFixCard}, cta="${t?.ctaText ?? ""}", overflow=${t?.overflowPx}px`,
        );
      }
      if (flagshipFindings.length > 0) {
        console.log(`  Flagship Advisories (${flagshipFindings.length}):`);
        for (const item of flagshipFindings.slice(0, 15)) {
          console.log(`    ! ${item}`);
        }
        if (flagshipFindings.length > 15) {
          console.log(`    ... +${flagshipFindings.length - 15} more (run with --json for full list)`);
        }
      }
      if (hardFailures.length > 0) {
        console.error(`  FAILED — ${hardFailures.length} geometry/runtime violation(s):`);
        for (const f of hardFailures) {
          console.error(`    - ${f}`);
        }
      } else {
        console.log(
          `[verify:geometry] PASS — 0 overflow, 0 clipped/overlapping controls, 0 native selects/checkboxes, 0 console errors, live WebGL canvas on all 3D views.`,
        );
      }
    }

    if (hardFailures.length > 0 && !BASELINE_ONLY) {
      process.exitCode = 1;
    }
  } finally {
    killBrowserTree(child);
    await sleep(150);
    try {
      fs.rmSync(tempProfile, {
        recursive: true,
        force: true,
        maxRetries: 6,
        retryDelay: 150,
      });
    } catch {
      // ignore temp cleanup errors on Windows file lock race
    }
  }
}

const isCliEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isCliEntry) {
  main().catch((err) => {
    console.error(`[verify:geometry] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
