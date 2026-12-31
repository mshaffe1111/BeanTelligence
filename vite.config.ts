import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

function resolveBuildStamp(): { version: string; buildId: string; builtAt: string } {
  const pkgPath = fileURLToPath(new URL("./package.json", import.meta.url));
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string };
  const version = pkg.version ?? "2.0.0";
  const builtAt = new Date().toISOString();
  const compactDate = builtAt.replace(/[-:T]/g, "").slice(0, 14);
  let shortSha = "local";
  try {
    const out = execSync("git rev-parse --short HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf8")
      .trim();
    if (out) shortSha = out;
  } catch {
    // Fresh repo before initial commit uses "local"
  }
  return {
    version,
    buildId: `${compactDate}-${shortSha}`,
    builtAt,
  };
}

function emitVersionJsonPlugin(stamp: {
  version: string;
  buildId: string;
  builtAt: string;
}): Plugin {
  const payload = JSON.stringify(stamp, null, 2);
  let outDir = "dist";
  return {
    name: "beantelligence-version-json",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? "").split("?")[0];
        if (cleanUrl === "/version.json") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json;charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(payload);
          return;
        }
        next();
      });
    },
    writeBundle() {
      const target = path.resolve(outDir, "version.json");
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, payload, "utf8");
    },
  };
}

const buildStamp = resolveBuildStamp();

export default defineConfig({
  base: "./",
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildStamp.buildId),
  },
  plugins: [emitVersionJsonPlugin(buildStamp)],
  resolve: {
    alias: {
      "@core": fileURLToPath(new URL("./src/core", import.meta.url)),
      "@ui": fileURLToPath(new URL("./src/ui", import.meta.url)),
      "@scene3d": fileURLToPath(new URL("./src/scene3d", import.meta.url)),
      "@app": fileURLToPath(new URL("./src/app", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    open: false,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: true,
    chunkSizeWarningLimit: 1250,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@pixi/3d")) {
            return "vendor-pixi-3d";
          }
          if (id.includes("node_modules/pixi.js")) {
            return "vendor-pixi-core";
          }
          return undefined;
        },
      },
    },
  },
});
