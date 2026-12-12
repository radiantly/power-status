import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

/**
 * Puts the demo's stand-in server in front of the app.
 *
 * Injected rather than imported, so no module the production build can reach
 * mentions it: `src/demo/` is unreferenced outside this mode and never enters
 * that build's graph at all.
 *
 * Both scripts are modules and neither is async, so they run in document order
 * -- which is the whole point of prepending this one. `head-prepend` is also
 * the default for a tag with no `injectTo`, but the ordering is the mechanism
 * here rather than an incidental, so it is stated.
 */
const demoServer = () => ({
  name: "demo-server",
  transformIndexHtml: {
    // Ahead of Vite's own HTML handling, which is what collects the page's
    // module scripts into the build. A tag added after that has been done is
    // left with the source path it was written with, and the built page asks
    // for a file that only exists before bundling.
    order: "pre",
    handler: () => [
      {
        tag: "script",
        attrs: { type: "module", src: "/src/demo/server.js" },
        injectTo: "head-prepend",
      },
    ],
  },
});

// The API is served from the same origin in production (Caddy fronts both the
// static bundle and the Rust server), so the client always talks to /api.
// In dev, proxy that prefix to the Rust server -- on :3000 by default, or to
// `API_URL` when set (e.g. a deployed server, to work against its data).
//
// Proxying rather than pointing the client elsewhere keeps the page and the API
// on one origin, as they are in production: nothing in the client changes and
// the server needs no CORS. `API_URL` is read here only and has no `VITE_`
// prefix, so it never reaches the bundle. `changeOrigin` sends the target's own
// Host, which a remote server behind Caddy needs to pick its certificate.
//
// Writes are proxied too: unlocking admin against a remote server edits that
// server's data.
//
// `--mode demo` builds the copy published for people with no server to point
// at: the same site, answering its own requests from a fixture. It is served
// from a domain root, so it needs no `base` of its own.
export default defineConfig(({ mode }) => {
  const demo = mode === "demo";
  const { API_URL = "http://localhost:3000" } = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
      demo && demoServer(),
    ],
    build: {
      outDir: demo ? "dist-demo" : "dist",
    },
    server: {
      proxy: {
        "/api": { target: API_URL, changeOrigin: true },
      },
    },
  };
});
