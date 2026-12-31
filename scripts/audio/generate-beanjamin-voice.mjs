#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "audio", "beanjamin");
const VOICE = "en-US-AndrewNeural";

const CLIPS = [
  ["welcome", "Hey there! I'm Beanjamin. Pick a coffee and let's dial in something great."],
  ["bloom", "Start your bloom pour. Gently wet the grounds and watch that dome rise."],
  ["pour_next", "Time for your next pour. Keep a calm, steady spiral near the center."],
  ["swirl", "Give the brewer one gentle swirl to settle a flat coffee bed."],
  ["drawdown", "Nice pour. Let it draw down clean until the bed sits flat."],
  ["brew_done", "Brew's done! Give the carafe a swirl and taste it while it's bright."],
  ["cup_saved", "Tasting logged. Your notes are saved safely in your local vault."],
  ["dialed_in", "Next cup adjusted. One crisp tweak at a time gets you to gold."],
  ["ai_filled", "Coffee details parsed. Give them a quick glance and you're ready to brew."],
  ["save_loaded", "Save file loaded cleanly. Every coffee and brew is right where you left it."],
];

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function run(cmd, args, retries = 1) {
  let lastError = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    const res = spawnSync(cmd, args, { stdio: "pipe", encoding: "utf8" });
    if (!res.error && res.status === 0) return;
    lastError = res.error ?? new Error(`${cmd} failed (${res.status}): ${(res.stderr || res.stdout).trim()}`);
    if (attempt < retries) {
      sleepMs(500 * attempt);
    }
  }
  throw lastError;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bt-voice-"));
  let totalBytes = 0;

  try {
    for (const [id, text] of CLIPS) {
      const rawFile = path.join(tmpDir, `${id}.raw.mp3`);
      const outFile = path.join(OUT_DIR, `${id}.mp3`);

      run("edge-tts", ["--voice", VOICE, "--text", text, "--write-media", rawFile], 4);

      run("ffmpeg", [
        "-y",
        "-i",
        rawFile,
        "-af",
        "silenceremove=start_periods=1:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-b:a",
        "32k",
        "-map_metadata",
        "-1",
        outFile,
      ]);

      const size = fs.statSync(outFile).size;
      totalBytes += size;
      console.log(`  [baked] public/audio/beanjamin/${id}.mp3 (${(size / 1024).toFixed(1)} KB)`);
      sleepMs(250);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const totalKb = totalBytes / 1024;
  console.log(`\n[audio:beanjamin] Generated ${CLIPS.length} studio clips — total ${totalKb.toFixed(1)} KB.`);
  if (totalKb > 200) {
    console.error(`[audio:beanjamin] ERROR: Total size ${totalKb.toFixed(1)} KB exceeds 200 KB budget!`);
    process.exit(1);
  }
}

main();
