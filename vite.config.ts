import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { headersFor } from "./tools/host.mjs";

// What people type here can be private, so the finished page may load its own files and nothing else, and has nowhere to send anything.
// That policy is in vercel.json. The page also carries a copy, for hosts that don't send it. Only a real header can say who may frame the page.
const policy = headersFor("/")["content-security-policy"].replace("; frame-ancestors 'none'", "");

// Where the page will live. Vercel says so itself, and for anywhere else you can: SITE=https://my-site.com/supercase npm run build
// Pictures for shared links need the whole address, and every file needs the folder.
const { SITE, VERCEL_PROJECT_PRODUCTION_URL: onVercel } = process.env, home = (SITE ?? (onVercel ? `https://${onVercel}` : "")).replace(/\/$/, "");

export default defineConfig({
  test: { css: true, testTimeout: 60_000 }, // the extension's stylesheets are part of what is tested, and a busy computer needs more than five seconds for some of it
  base: home ? new URL(`${home}/`).pathname : "/",
  plugins: [{
    name: "icon", // the extension's, inside the page, because its policy lets no other pictures in
    transformIndexHtml: () => [{ tag: "link", attrs: { rel: "icon", href: `data:image/svg+xml,${encodeURIComponent(readFileSync("src/extension/icon.svg", "utf8"))}` }, injectTo: "head" }],
  }, {
    name: "link-preview",
    apply: "build",
    transformIndexHtml: () => (home ? [
      { tag: "link", attrs: { rel: "canonical", href: `${home}/` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:url", content: `${home}/` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image", content: `${home}/card.png` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:alt", content: "Text in Supercase: typos fixed, a cuss word and a password blurred, AI slop underlined and rm -rf in red" }, injectTo: "head" },
    ] : []),
  }, {
    name: "content-policy",
    apply: "build",
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" }],
  }, {
    name: "preview-headers",
    configurePreviewServer: ({ middlewares }) => {
      middlewares.use((q, r, next) => {
        for (const [k, v] of Object.entries(headersFor(new URL(q.url ?? "/", "http://localhost").pathname))) r.setHeader(k, v);
        next();
      });
    },
  }],
  build: {
    chunkSizeWarningLimit: 1100, // the web font packer, loaded only when someone asks for a web font
    modulePreload: { polyfill: false }, // help for old browsers with scripts in many pieces, and there is only one here
  },
});
