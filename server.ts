import path from "node:path";
import express from "express";
import { createAuthApp } from "./server/authApp.js";
import { getAppUrl } from "./server/oauthHelpers.js";

export { createAuthApp };

async function startServer() {
  const app = createAuthApp();
  const isProd = process.env.NODE_ENV === "production" || process.argv.includes("--production");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configLoader: "runner",
      server: { middlewareMode: true },
      appType: "spa",
      configFile: path.resolve(process.cwd(), "vite.config.ts"),
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith(".webmanifest")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          } else if (
            filePath.endsWith(`${path.sep}sw.js`) ||
            filePath.endsWith(`${path.sep}registerSW.js`)
          ) {
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
            res.setHeader("Service-Worker-Allowed", "/");
          }
        },
      })
    );
    app.get(/^\/(?!api\/|auth\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (isProd ? "0.0.0.0" : new URL(getAppUrl()).hostname);
  app.listen(port, host, () => {
    console.log(`RFE Foam Pro server running at ${getAppUrl()}`);
  });
}

// Only start listening when executed directly as the server entry point
const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(process.cwd(), "server.ts");

if (isMainModule || process.env.RFE_START_SERVER === "1") {
  startServer().catch((err) => {
    console.error("Failed to start RFE Foam Pro server:", err);
    process.exit(1);
  });
}
