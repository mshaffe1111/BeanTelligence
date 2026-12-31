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
      horizontalOverflowPx,
      homeScrollOverflowPx: route === 'home' ? Math.max(0, Math.round(scrollHeight - vh)) : 0,
      nativeSelects,
      nativeCheckboxes,
      interactiveCount: interactiveEls.length,
      under24,
      under44Count: under44.length,
      under44Sample: under44.slice(0, 8),
      clippedRight,
      hudOverlaps,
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
            if (data.hudOverlaps.length > 0) {
              hardFailures.push(
                `[${tag}] Overlapping controls: ${data.hudOverlaps.map((o) => `${o.group}:${o.a}<->${o.b}(${o.overlapPx})`).join(", ")}`,
              );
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
          } catch (stepErr) {
            throw new Error(
              `At [${vp.name} #/${route}]: ${stepErr instanceof Error ? stepErr.message : String(stepErr)}`,
            );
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
