# otherdev-web

Astro 7 + Svelte 5, fully static (no server, no adapter), deployed to Cloudflare as an assets-only Worker. Content is files in the repo, media is on R2. No CMS, no database.

## Working here

- Bun only. `bun run check` is lint, `check:i18n`, `typecheck` (`astro check` plus `svelte-check`) and `test` (`vitest run`; `bun test` is a different runner). Don't run it or `typecheck` while a dev server is up: it re-optimises the shared `.vite` cache under the server and breaks islands.
- `src/lib/cn-tables.ts` is generated (gitignored) on every dev start and build, and by `typecheck` (`scripts/cn-tables.ts`), so a fresh clone needs nothing first. Its options are `cn.options.mjs`.
- TypeScript stays on 6: `@astrojs/check` and `@astrojs/svelte` peer-depend on `^5 || ^6`, TS 7 is unsupported.
- Run `bunx @sveltejs/mcp@latest svelte-autofixer <file> --svelte-version 5` on every `.svelte` file. Runes only.
- For any Astro API, config, routing or adapter question, query the `astro-docs` MCP (`.mcp.json`) and ctx7 `/withastro/docs` before writing code. Versions here are newer than training data.
- Bun's global store stays on, so `vite.server.fs.allow` takes the store path from `svelte`'s real path (`astro.config.mjs`). Anything the app imports directly must be in `package.json`.
- Imports use the `@/` alias for `src/` (`tsconfig` paths, resolved by Vite), never `../`. `import.meta.glob` keys then start `/src/`.
- Fonts: use `fontProviders.local()`. In Astro 7.4 `npm()` hands `file://` URLs to `fetch()` and stops the dev server.
- Controls and rules come from shadcn-svelte (`src/lib/components/ui`), restyled through the tokens in `src/styles/`. The one exception is the mobile menu, a native popover. Leave unused vendored folders and their packages alone. When a page starts using a folder, add it to the `@source` lines in `global.css` and to `cn.options.mjs`.
- UI SDK (`@ui-sdk/svelte`, beta, unstyled) is only for a real gap the kit has for visitors; nothing uses it today. Before using it, follow the `ui-sdk` skill and read `node_modules/@ui-sdk/svelte/docs/llms.txt`, and style it with the site tokens, not its `web.css`.

## Rules

- The design is settled: no visual or UX change unless asked. Invisible improvements are fine (semantics, keyboard, screen reader, a larger hit area that moves and repaints nothing, a focus ring only keyboard users see). Anything a mouse user would notice is proposed to the owner first.
- The home page ships no framework JavaScript: no `client:` island on it or in anything it imports. Islands are fine on other pages.
- No code comment may reach the browser: `{/* */}` in `.astro`; in `.svelte` comments live in the script block. Never `<!-- -->`.
- Never use older photos of people. Copy changes only when asked, in all five languages.
- Arabic and Urdu are right to left: logical classes (`ms-`, `pe-`, `start-`), not left and right.

## Before calling a change done

1. `bun run check`, with no dev server running. `build` and `deploy` run it too. It includes `src/guards.test.ts`. Fix the code, not the guard; a real exception is a `guard-ignore <rule>: <reason>` comment (Biome: `biome-ignore` with a reason).
2. Anything a visitor sees: `bun run check:browser` against a running dev server (about 2 minutes, uses the installed `agent-browser`; never add Playwright). Another port: `bun run check:browser http://localhost:4322`. Add a new template to `PAGES` and a new control to its keyboard checks. `KNOWN` holds the failures only a design change can fix.
3. Look at screenshots at 1440 and on a phone size.

After a deliberate kit update, `bun run test -u` and commit `src/vendored.sha256` with it.

## Content and media

- Content lives in `src/content/` as markdown/JSON behind Zod schemas (`astro/zod`, Zod 4) in `src/content.config.ts`. Every collection needs a `glob` or `file` loader. Nothing hardcoded in components.
- Media is served from R2 (`image.remotePatterns` for optimisation). Large files stay out of git. R2 layout: `site/projects/<slug>/<file>` (slug = content id), `site/team`, `site/video`, `site/misc`.

## Motion

- GSAP + ScrollTrigger + Lenis. Lenis runs with `autoRaf: false`, driven by `gsap.ticker`; `lenis.on('scroll', ScrollTrigger.update)`; `gsap.ticker.lagSmoothing(0)`.
- No `<ClientRouter />`: every navigation is a full page load (native `@view-transition` crossfade). Prefetch is off on purpose: with hover prefetch many navigations skipped that transition. Init scripts at module top level and don't tear down: `astro:page-load` / `astro:before-swap` never fire, and `pagehide`/`unload` teardown would break bfcache. Use `gsap.matchMedia()` for breakpoints and `prefers-reduced-motion`.
- Animate transform and opacity only. Load the `gsap-*` and `lenis` skills before touching scroll scenes; `motion` for general animation practice.

## Deploy

`bun run deploy` (`bun run build && wrangler deploy`; `build` is `check` then `astro build`). Response headers are in `public/_headers`: `/_astro/` is cached for a year. If Cloudflare builds from the repo, it needs the build variable `BUN_VERSION=1.4.5`: its default Bun can't read this lockfile. `wrangler.jsonc` has no `main`: `dist/` is the whole site. Add `@astrojs/cloudflare` v13+ only when a `prerender = false` route (the chat) arrives.
