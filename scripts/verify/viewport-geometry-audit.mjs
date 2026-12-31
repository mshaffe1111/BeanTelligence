#!/usr/bin/env node
/**
 * BeanTelligence — Automated Multi-Viewport Layout, Touch-Target & 3D-Stage Geometry Audit
 * (`npm run verify:geometry`)
 *
 * Drives local headless Edge/Chrome via native CDP over Node's built-in WebSocket (0 npm deps)
 * across target mobile & desktop viewports (`360x780`, `390x844`, `844x390`, `1280x800`, `1440x900`)
 * and all 7 SPA routes using `?qa=1` sandbox mode so user `localStorage` is never touched.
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

const ROUTES = ["home", "gear", "brew", "shop", "entry", "cupping", "dial-in"];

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
      } else if (h < 43.5 || w < 43.5) {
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

    // BT-099: On #/cupping Quick Taste, measure .bt-taste-pad__readout vs .bt-nav at scrollY = 0
    let cuppingReadout = null;
    if (route === 'cupping') {
      const readout = document.querySelector('[data-screen="cupping"] .bt-taste-pad__readout');
      const nav = document.querySelector('.bt-nav');
      if (readout && isVisible(readout) && nav && isVisible(nav)) {
        const rr = readout.getBoundingClientRect();
        const nr = nav.getBoundingClientRect();
        cuppingReadout = {
          visible: true,
          scrollY: Math.round(window.scrollY || 0),
          readoutBottom: Math.round(rr.bottom),
          navTop: Math.round(nr.top),
          overflowBelowNavPx: Math.round(rr.bottom - nr.top),
        };
      } else {
        cuppingReadout = {
          visible: Boolean(readout && isVisible(readout)),
          scrollY: Math.round(window.scrollY || 0),
          readoutBottom: 0,
          navTop: 0,
          overflowBelowNavPx: 0,
        };
      }
    }

    // Stage 3D geometry audit on #/home and #/brew
    let stage = null;
    if (route === 'home' || route === 'brew') {
      const host = document.querySelector(
        route === 'home' ? '.bt-home-stage__canvas' : '.bt-stage-canvas-host',
      );
      const frame = document.querySelector(route === 'home' ? '.bt-home-stage' : '.bt-stage-frame');
      const canvas = host ? host.querySelector('canvas') : null;
      const fallback = host ? host.querySelector('[data-stage-svg-fallback]') : null;
      const frameRect = frame ? frame.getBoundingClientRect() : null;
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
        canvasW: canvasRect ? Math.round(canvasRect.width) : 0,
        canvasH: canvasRect ? Math.round(canvasRect.height) : 0,
        viewportHeightPct: canvasRect ? Math.round((canvasRect.height / vh) * 100) : 0,
      };
    }

    return {
      route,
      viewport: { vw, vh },
      scrollHeight: Math.round(scrollHeight),
      horizontalOverflowPx,
      homeScrollOverflowPx: route === 'home' ? Math.max(0, Math.round(scrollHeight - vh)) : 0,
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
        await sleep(SOFTWARE_GL ? 1400 : 900);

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
            if (route === "cupping" && vp.name === "mobile-390") {
              if (!data.cuppingReadout?.visible) {
                hardFailures.push(`[${tag}] BT-099 .bt-taste-pad__readout missing or hidden on Quick Taste`);
              } else if (data.cuppingReadout.readoutBottom > data.cuppingReadout.navTop + 2) {
                hardFailures.push(
                  `[${tag}] BT-099 .bt-taste-pad__readout sits behind/below .bt-nav at scrollY=0 (readoutBottom=${data.cuppingReadout.readoutBottom}px > navTop=${data.cuppingReadout.navTop}px, +${data.cuppingReadout.overflowBelowNavPx}px)`,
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
                const minStageH = vp.height < 450 ? 180 : route === "home" ? 240 : 240;
                if (data.stage.canvasH < minStageH) {
                  flagshipFindings.push(
                    `[${tag}] BT-080 cramped 3D stage canvas height: ${data.stage.canvasH}px (${data.stage.viewportHeightPct}% vh; target >= ${minStageH}px)`,
                  );
                  if (data.stage.canvasH < 200 && vp.height >= 600) {
                    hardFailures.push(`[${tag}] Severely cramped 3D canvas height: ${data.stage.canvasH}px`);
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
                    const barBtn = document.querySelector('[data-cam-preset="bar"]');
                    if (barBtn instanceof HTMLElement) barBtn.click();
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
            data: {},
            extra: {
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
            await sleep(SOFTWARE_GL ? 900 : 500);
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
            { expression: "sessionStorage.removeItem('beantelligence:qa-sandbox:v6');" },
            18000,
          );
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
      for (const sEntry of results.filter((r) => r.stickyDeck)) {
        const s = sEntry.stickyDeck;
        console.log(
          `  Sticky Deck Scroll Check (${sEntry.vp} #/gear @scrollY=${s.actualScrollY}): topbarBottom=${s.topbarBottom}px, deckTop=${s.deckTop}px, dialTop=${s.dialTop}px, deckH=${s.deckHeight}px`,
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
    try {
      fs.rmSync(tempProfile, { recursive: true, force: true });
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
