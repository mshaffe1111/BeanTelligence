#!/usr/bin/env node
import process from "node:process";

const urlArg = process.argv.find((arg) => arg.startsWith("--url="));
const rawUrl = urlArg
  ? urlArg.slice("--url=".length)
  : process.env.PREVIEW_URL || "http://localhost:5173";
const parsedUrl = new URL(rawUrl);
const baseUrl = `${parsedUrl.origin}${parsedUrl.pathname.replace(/\/$/, "")}`;

const STUDIO_VOICE_CLIPS = [
  "welcome",
  "bloom",
  "pour_next",
  "swirl",
  "drawdown",
  "brew_done",
  "cup_saved",
  "dialed_in",
  "ai_filled",
  "save_loaded",
];

async function checkEndpoint(pathname, expectedSubstring) {
  const url = `${baseUrl}${pathname}`;
  const res = await fetch(url);
  if (res.status !== 200) {
    throw new Error(`${url} returned HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength === 0) {
    throw new Error(`${url} returned empty body`);
  }
  if (expectedSubstring && !buf.toString("utf8").includes(expectedSubstring)) {
    throw new Error(`${url} missing expected marker: ${expectedSubstring}`);
  }
  return { url, status: res.status, bytes: buf.byteLength };
}

async function main() {
  const indexRes = await fetch(`${baseUrl}/`);
  if (indexRes.status !== 200) {
    throw new Error(`${baseUrl}/ returned HTTP ${indexRes.status}`);
  }
  const indexHtml = await indexRes.text();
  const entryScriptMatch = indexHtml.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/i);
  const entryScriptPath = entryScriptMatch
    ? "/" + entryScriptMatch[1].replace(/^\.?\//, "")
    : "/src/main.ts";

  const checks = [
    await checkEndpoint("/", '<div id="app">'),
    await checkEndpoint("/", "family=Fraunces"),
    await checkEndpoint("/", "Plus+Jakarta+Sans"),
    await checkEndpoint("/", "./models/kettle.glb"),
    await checkEndpoint(entryScriptPath),
    await checkEndpoint("/version.json", '"buildId"'),
    await checkEndpoint("/manifest.webmanifest", '"BeanTelligence"'),
    await checkEndpoint("/icons/favicon.svg", "<svg"),
    await checkEndpoint("/icons/apple-touch-icon.png"),
    await checkEndpoint("/icons/icon-192.png"),
    await checkEndpoint("/icons/icon-512.png"),
    await checkEndpoint("/models/kettle.glb"),
    await checkEndpoint("/models/beanjamin_v2.glb"),
  ];

  for (const clip of STUDIO_VOICE_CLIPS) {
    checks.push(await checkEndpoint(`/audio/beanjamin/${clip}.mp3`));
  }

  const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
  const manifest = await manifestRes.json();
  if (Array.isArray(manifest.icons)) {
    for (const icon of manifest.icons) {
      if (icon?.src && !icon.src.startsWith("data:")) {
        const cleanPath = "/" + icon.src.replace(/^\.?\//, "");
        checks.push(await checkEndpoint(cleanPath));
      }
    }
  }

  console.log(`[verify:live] PASS — ${baseUrl} verified (${checks.length} endpoints HTTP 200):`);
  for (const item of checks) {
    console.log(`  - ${item.status} ${item.url} (${item.bytes} bytes)`);
  }
}

main().catch((error) => {
  console.error(`[verify:live] FAIL — ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
