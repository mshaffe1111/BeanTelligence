import { bootstrapApp } from "./app/bootstrap.ts";

const rootEl = document.getElementById("app");
if (!rootEl) {
  throw new Error("Missing #app mount container in index.html");
}

const runtime = bootstrapApp(rootEl);

let cleanedUp = false;
const cleanupRuntime = (): void => {
  if (cleanedUp) return;
  cleanedUp = true;
  runtime.dispose();
};

// Release PixiJS GPU context cleanly on pagehide only (preserving BFCache & preventing
// Chromium reload context churn — BT-056).
window.addEventListener("pagehide", cleanupRuntime);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener("pagehide", cleanupRuntime);
    cleanupRuntime();
  });
}
