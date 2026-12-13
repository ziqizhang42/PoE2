import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from "vite";

const backendOrigin = process.env["BACKEND_ORIGIN"] ?? "http://127.0.0.1:3000";

/**
 * The engine's threads need a cross-origin isolated page, as Caddy serves it in
 * production (caddy/site.caddy). Set here rather than in `server.headers`,
 * which leaves 304 responses without them, and Safari then refuses the threads.
 */
function crossOriginIsolation(): Plugin {
  const isolate = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((_request, response, next) => {
      response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
      next();
    });
  };
  return {
    name: "poe2-cross-origin-isolation",
    configureServer: isolate,
    configurePreviewServer: isolate,
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), crossOriginIsolation()],
  // The engine's threads are module Workers, tested with ES-module bundles.
  worker: { format: "es" },
  // The engine is plain ES modules with no dependencies, so it is served as
  // installed rather than prebundled. A prebundle is only refreshed when the dev
  // server starts, so after an upgrade it kept the old engine's API beside the
  // new engine's files, which the Worker loads by URL.
  optimizeDeps: { exclude: ["@poe2/engine-wasm"] },
  server: {
    port: 5173,
    proxy: {
      // Forward the browser IP through the one trusted Vite hop. `changeOrigin`
      // rewrites Host but preserves Origin for the WebSocket allow-list.
      "/api": {
        changeOrigin: true,
        target: backendOrigin,
        ws: true,
        xfwd: true,
      },
      "/health": {
        changeOrigin: true,
        target: backendOrigin,
        xfwd: true,
      },
      "/ready": {
        changeOrigin: true,
        target: backendOrigin,
        xfwd: true,
      },
    },
    strictPort: true,
  },
});
