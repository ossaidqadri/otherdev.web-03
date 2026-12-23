[![The Other Dev home page: a white serif headline on a sky that runs from dark brown through navy to blue](.github/images/home.webp)](https://otherdev.com)

# otherdev.com

The site of Other Dev, a design and software studio in Karachi. It is a static [Astro](https://astro.build) site in five languages, with a few Svelte islands and scenes that move as you scroll. There is no server, CMS or database: the words are files in this repo, and Cloudflare serves the built pages.

## Run it

You need [Bun](https://bun.sh) and Node 22.23.4 or newer.

```sh
cd astro
bun install
bun run dev            # http://localhost:4321
```

There are two checks. The first needs the dev server stopped, because the type check rebuilds a cache the server is using. The second needs it running.

```sh
bun run check          # lint, translations, types, tests
bun run check:browser  # the site in a real browser, about two minutes
```

The browser check uses [agent-browser](https://github.com/vercel-labs/agent-browser), which you install yourself. It opens one page of each kind and covers accessibility, keyboard use, page widths from 320 to 1440 px, reduced motion and console errors.

> [!IMPORTANT]
> A push to `main` goes live on the repository Cloudflare is connected to. `bun run deploy` also goes live, straight from your machine.

## Add work or a post

A case study is one Markdown file in `astro/src/content/projects/`, and a post is one in `astro/src/content/blog/`. The file name becomes the address, so `nyx.md` is at [/work/nyx/](https://otherdev.com/work/nyx/).

```md
---
{
  "title": "Nyx, an Admin UI for OpenWrt",
  "year": 2026,
  "tags": ["Design", "Technology"],
  "excerpt": "The first sentence is also the opening line of the page.",
  "cover": {
    "src": "https://media.otherdev.com/site/projects/nyx/cover.webp",
    "alt": "What the picture shows",
    "width": 2400,
    "height": 1350
  }
}
---

The case study, in Markdown.
```

Pictures and video live on `media.otherdev.com`, not in git. Their built copies are cached for a year under a name made from their address, so give a changed picture a new file name.

To feature a project on the home page, add its file name without `.md` to `featured` in every `astro/src/content/pages/<language>/home.json`.

## Languages

English, Chinese, Spanish, Arabic and Urdu. Pages, services and legal text are translated. Case studies and posts are in English only.

English is the source. If you change it, change all five: `bun run check:i18n` compares each translation with the English and fails on a missing line, an altered link or price, or a sentence nobody translated. It can't judge the wording, so ask someone who reads the language.

Arabic and Urdu run right to left. Write `ms-4` and `start-0`, never `ml-4` and `left-0`, and the layout turns itself around.

To add a language, list it in `astro/src/i18n/locales.ts` and add its files beside the others. Its pages appear once `astro/src/content/site/<code>.json` exists.

## Scenes

![The approach page part-way through its scroll: the word Create over a peach hibiscus opening in a field](.github/images/approach.webp)

A scene is a tall section with a pinned screen inside it. You mark it up, and the scroll script reports where the visitor is:

```astro
<section class="relative h-[200vh]" data-scene data-on-at="0.5" data-navbar-theme="light">
  <div class="sticky top-0 h-svh">…</div>
</section>
```

| The section gets | When | Use it for |
|---|---|---|
| `data-in` | Its top reaches the middle of the screen, once | Words that fade in one by one |
| `--p` | On every scroll, from 0 to 1 | Anything that follows the scroll |
| `data-on` | Past `data-on-at` | Text that changes colour as the sky darkens |

`data-navbar-theme` is the colour of the header while the section is under it: `light` for white text, `dark` for black.

Two rules keep this fast and usable:

- **The page works before any of it loads.** The scroll code arrives after the page has loaded and the browser is idle. The home page ships no framework JavaScript at all, and a test fails if that changes.
- **Reduced motion gets a complete page.** The scroll code never loads, so each scene needs a still version in CSS. Check it before you call a scene done.

## For language models

[/llms.txt](https://otherdev.com/llms.txt) is a plain index of the site, and every case study and post has a Markdown twin: add `.md` to the address, as in [/work/nyx.md](https://otherdev.com/work/nyx.md). Both are built from the same files as the pages, so they never fall behind.

## Settings

Both are read at build time, and neither is needed locally.

| Variable | Default | What it does |
|---|---|---|
| `SITE_URL` | `https://otherdev.com` | The address in canonical links, the sitemap and `llms.txt` |
| `SENTRY_AUTH_TOKEN` | none | Uploads source maps, so errors in Sentry point at real code. Without it the upload is skipped |

---

[![The footer: a golden flower on a sunset sky, which moves as you scroll](.github/images/footer.webp)](https://otherdev.com/contact/)
