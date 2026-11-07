// @ts-check
import { realpathSync } from "node:fs";
import { dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import partytown from "@astrojs/partytown";
import { sentryAstro } from "@sentry/astro/integration";
import svelte from "@astrojs/svelte";
import sitemap from "@astrojs/sitemap";
import { defineConfig, fontProviders } from "astro/config";
import { cn } from "cn/vite";
import { defaultLocale, localeCodes, locales } from "./src/i18n/locales.ts";

import tailwindcss from "@tailwindcss/vite";

// Bun's global store keeps packages outside the project and Vite's dev server
// refuses to serve files from there. Derived from Svelte's real path, not written
// down, so it follows whatever cache dir each machine uses.
const svelteFile = realpathSync(fileURLToPath(import.meta.resolve("svelte/package.json")));
const packageStore = dirname(svelteFile.slice(0, svelteFile.lastIndexOf(`${sep}node_modules${sep}`)));

// Canonical origin: drives canonical URLs, OG URLs and the sitemap. Preview builds
// set SITE_URL so they do not claim the production address.
const SITE = process.env.SITE_URL ?? "https://otherdev.com";

// https://astro.build/config
export default defineConfig({
  site: SITE,
  // Fully static: no server, so no adapter. Add @astrojs/cloudflare (v13+) only when
  // the chat endpoint arrives, with `export const prerender = false` on that route.
  output: "static",
  // The locale list lives in src/i18n/locales.ts. English stays unprefixed; the others go under /<code>/.
  i18n: { defaultLocale, locales: localeCodes, routing: { prefixDefaultLocale: false } },
  // Project and team images live on R2. <Image> fetches them at build and writes resized, cropped webp files
  // (srcset) next to the site, so a card never downloads a 2400px original.
  image: { remotePatterns: [{ protocol: "https", hostname: "media.otherdev.com" }] },
  // Self-hosted at build (hashed URLs, preload from the layout). `local()` on purpose: in
  // Astro 7.4 `npm()` hands file:// URLs to fetch() and stops the dev server.
  fonts: [
    {
      // Variable sans: wght axis 300-900 (read from the font's fvar table).
      name: "Saans",
      cssVariable: "--font-saans",
      provider: fontProviders.local(),
      fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
      options: { variants: [{ weight: "300 900", style: "normal", src: ["./src/assets/fonts/saans-variable.woff2"] }] },
    },
    {
      // Static condensed serif, one weight: headings only.
      name: "Serrif",
      cssVariable: "--font-serrif",
      provider: fontProviders.local(),
      fallbacks: ["Georgia", "serif"],
      options: { variants: [{ weight: 400, style: "normal", src: ["./src/assets/fonts/serrif-condensed-regular.woff2"] }] },
    },
  ],
  integrations: [
    svelte(),
    // Runs GTM in a web worker. The integration injects the loader into every <head> and copies the lib to /~partytown/.
    // dataLayer.push is forwarded so page code can still push events from the main thread.
    partytown({ config: { forward: ["dataLayer.push"] } }),
    // Browser errors only: the site is static, so there is no server runtime to instrument. Source maps upload on build
    // when SENTRY_AUTH_TOKEN is set (skipped otherwise); runtime options live in sentry.client.config.ts.
    sentryAstro({
      org: "other-dev",
      project: "otherdev-web",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      enabled: { client: true, server: false },
      // One release per deploy (Workers Builds injects the commit); falls back to git on a local build.
      release: { name: process.env.WORKERS_CI_COMMIT_SHA },
      bundleSizeOptimizations: { excludeDebugStatements: true },
    }),
    // 404 is already left out by default; the filter keeps it that way if the page name changes.
    sitemap({
      filter: (page) => !/\/404\/?$/.test(page),
      i18n: { defaultLocale, locales: Object.fromEntries(localeCodes.map((c) => [c, locales[c].lang])) },
    }),
  ],
  vite: {
    // Setting allow replaces Vite's default, so the project root goes back in.
    server: { fs: { allow: [process.cwd(), packageStore] } },

    // Islands load dynamically, so the HTML-entry scan misses their dependencies and
    // Vite would pre-bundle them mid-session (504 "Outdated Optimize Dep").
    optimizeDeps: { entries: ["src/**/*.{astro,svelte}"] },

    // cn's merge table is cut down to the classes these files use (generated into src/lib/cn-tables.ts on every
    // dev start and build), which keeps the islands small. Same folders as the @source lines in global.css.
    plugins: [
      tailwindcss(),
      cn({
        content: [
          "src/{pages,components,layouts,scripts}/**/*.{astro,svelte,ts}",
          "src/lib/components/ui/{accordion,badge,button,card,checkbox,collapsible,input,label,separator}/**/*.{svelte,ts}",
        ],
        out: "src/lib/cn-tables.ts",
      }),
    ],
  },
});