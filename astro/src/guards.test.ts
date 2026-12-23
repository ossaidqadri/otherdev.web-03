// Standards nothing else fails on. Biome (biome.json) covers raw controls, ../ imports and the UI SDK root entry.
// An exception is a comment on the reported line or directly above it, inside the tag if need be:
// guard-ignore <rule>: <reason>
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { describe, expect, it } from "vitest";
// biome-ignore lint/style/noRestrictedImports: the cn options sit above src, outside its alias.
import cnOptions from "../cn.options.mjs";
// biome-ignore lint/style/noRestrictedImports: the Svelte config sits above src, outside its alias.
import svelteConfig from "../svelte.config.js";

type Files = Record<string, string>;

const src = fileURLToPath(new URL(".", import.meta.url));
/** Line endings are normalised so a Windows checkout reads the same. */
const read = (path: string) => readFileSync(`${src}${path}`, "utf8").replaceAll("\r\n", "\n");
const paths = readdirSync(src, { recursive: true, encoding: "utf8" })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => /\.(?:astro|svelte|ts|js|css)$/.test(path))
  .sort();
const load = (wanted: (path: string) => boolean): Files => Object.fromEntries(paths.filter(wanted).map((path) => [path, read(path)]));

const VENDORED = /^lib\/(?:components\/ui\/|hooks\/|utils\.ts$|highlighter\.ts$)/;
const vendored = load((path) => VENDORED.test(path));
// cn-tables.ts is generated, content/ is writing rather than code.
const ours = load((path) => !(VENDORED.test(path) || path === "lib/cn-tables.ts" || path.startsWith("content/") || path.endsWith(".test.ts")));

const lineAt = (text: string, index: number) => text.slice(0, index).split("\n").length;

type Found = { 0: string; index: number };

/** What can hold a `>` or a brace without ending the tag, and the braces and `>` themselves. */
const TOKEN = /[{}>]|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|(?<![:\\])\/\/.*/g;

/** Past the `>` that closes the tag opened before `from`: braces are counted, so `=>` doesn't end it. */
function tagEnd(text: string, from: number): number | undefined {
  const token = new RegExp(TOKEN);
  token.lastIndex = from;
  let depth = 0;
  for (let match = token.exec(text); match; match = token.exec(text)) {
    if (match[0] === "{") depth += 1;
    else if (match[0] === "}") depth -= 1;
    else if (match[0] === ">" && depth === 0) return token.lastIndex;
  }
  return undefined;
}

/** Whole opening tags. One with no end found is returned cut short, so that it is reported, not skipped. */
const tags = (name: string) => (text: string): Found[] =>
  // The look-behind skips type arguments, such as $props<Input>().
  Array.from(text.matchAll(new RegExp(String.raw`(?<![\w$])<(?:${name})(?![\w.-])`, "g")), ({ 0: start, index }) => ({
    0: text.slice(index, tagEnd(text, index + start.length) ?? index + start.length),
    index,
  }));
const ANY_TAG = String.raw`[A-Za-z][\w.:-]*`;
const TEXT_INPUT = tags(String.raw`(?:[A-Z]\w*\.)?\w*(?:Input|Textarea)|InputOTP\.Root`);
const NOT_TEXT = String.raw`\{\.\.\.|type=\{?["'](?:checkbox|radio|hidden|file|range)["']`;
const MARKUP_FILE = /\.(?:astro|svelte)$/;

/** What a focus style has to share with the match: its opening tag, else its CSS block or its statement. */
function around(text: string, { 0: match, index }: Found): string {
  const tag = tags(ANY_TAG)(text).findLast((found) => found.index <= index && index < found.index + found[0].length);
  if (tag) return tag[0];
  const ends = match.startsWith("outline:") ? ["{", "}"] : ["{", "}", ";"];
  const from = Math.max(...ends.map((end) => text.lastIndexOf(end, index)));
  const to = ends.map((end) => text.indexOf(end, index)).filter((at) => at >= 0);
  return text.slice(from + 1, Math.min(text.length, ...to));
}

const blank = (text: string, parts: RegExp) => text.replace(parts, (part) => part.replace(/[^\n]/g, " "));

/** `//` and `/*` comments inside a script or style that Astro sends as written. `://` is an address. */
const inlineComments = (text: string): Found[] =>
  Array.from(text.matchAll(/(<(script|style)\b[^>]*\bis:inline\b[^>]*>)([\s\S]*?)<\/\2>/g)).flatMap(({ 1: open = "", 3: body = "", index }) =>
    Array.from(body.matchAll(/(?<!:)\/\/|\/\*/g), (found) => ({ 0: found[0], index: index + open.length + found.index })),
  );

/** Every `disabled` on a button, save one that only says a request is running. */
const disabledActions = (text: string): Found[] =>
  tags(String.raw`(?:[A-Z]\w*\.)?\w*(?:Button|Submit|Action)|button`)(text).filter(({ 0: tag }) => {
    // Quoted values are emptied, so a title that says "disabled" doesn't count.
    const attributes = tag.replace(/=\s*(?:"[^"]*"|'[^']*')/g, '=""');
    const rest = attributes.replace(/\sdisabled=\{\s*(?:\w+\.)*(?:pending|loading|submitting|sending)\s*\}/g, "");
    return /\s(?:disabled(?=[\s/>=])|\{disabled\})/.test(rest);
  });

interface Rule {
  id: string;
  fix: string;
  find: RegExp | ((text: string) => Found[]);
  /** Which files it reads; all of ours if not said. */
  files?: RegExp;
  /** Parts it doesn't read. They are blanked, so line numbers stay. */
  skip?: RegExp;
  /** A match is fine when it, or what `scope` returns for it, fits this. */
  unless?: RegExp;
  scope?: (text: string, match: Found) => string;
  bad: string[];
  good: string[];
}

const rules: Rule[] = [
  {
    id: "html-comment",
    fix: "An HTML comment reaches the browser. Use {/* */} in .astro, and // in the script block in .svelte.",
    files: MARKUP_FILE,
    // Frontmatter runs at build time and is never sent.
    skip: /^---\n[\s\S]*?\n---/g,
    find: /<!--/g,
    bad: ["<!-- why -->", "<div><!-- why --></div>"],
    good: ["{/* why */}", "// why", "<!doctype html>", "---\n// never use <!-- --> here\n---"],
  },
  {
    id: "inline-comment",
    fix: "An is:inline script or style is sent as written, comments and all. Move the comment above it, in {/* */}.",
    files: MARKUP_FILE,
    find: inlineComments,
    bad: ["<script is:inline>// why</script>", "<style is:inline>/* why */</style>"],
    good: ['<script is:inline>fetch("https://x.test")</script>', "<script>// bundled, so stripped</script>", "{/* why */}\n<script is:inline></script>"],
  },
  {
    id: "physical-side",
    fix: "Arabic and Urdu read right to left: use the logical class (ms-, pe-, start-, text-end, border-s, rounded-e).",
    // Comments may name a side.
    skip: /(?<=^|[\s{;])(?:\{?\/\*[\s\S]*?\*\/\}?|\/\/.*)/gm,
    // Classes, then CSS declarations. Plain `left:` is left alone: it places things by a pointer's position.
    // An ltr: or rtl: class is one half of a pair.
    find: /(?:margin|padding|border)-(?:left|right)(?:-(?:width|style|color))?\s*:|text-align\s*:\s*(?:left|right)\b|(?<![\w-])(?<!(?:ltr|rtl):(?:[\w-]+:)*)-?(?:(?:ml|mr|pl|pr|left|right|scroll-[mp][lr])-(?:\d|\[|\(|px\b|auto\b|full\b)|(?:border|rounded)-(?:[lr]|[tb][lr])(?![a-z])|(?:text|float|clear)-(?:left|right)(?![\w-]))/g,
    bad: ["<style>.x { padding-right: 4px }</style>", 'style="margin-left:4px"', 'class="[margin-left:4px]"', ".x { text-align: left; }", ".x { @apply ml-4; }", 'class="ml-2"', 'class="md:pr-[var(--x)]"', 'class="-mr-2.5"', 'class="left-0"', 'class="right-(--x)"', 'class="text-left"', 'class="border-l"', 'class="rounded-tr-lg"'],
    good: ['class="ms-2 pe-4 start-0 end-full text-start border-s rounded-e-lg rounded-lg border-border"', 'class="-translate-x-1/2 transition-[left,top] slide-in-from-left-10"', "left: var(--x, 50%);", 'class="ltr:left-0 rtl:right-0"', 'class="rtl:md:-mr-2"', "{/* moved right-0 of it */}", "/* margin-left: 0 */"],
  },
  {
    id: "transition-all",
    fix: "Name the properties that move (transition-colors, transition-[opacity,visibility]).",
    // The last form names no property, which means all.
    find: /\btransition-(?:all\b|\[all\])|\btransition(?:-property)?\s*:\s*(?:[^;{}"'\n]*[\s,])?all(?![\w-])|\btransition\s*:\s*(?:(?:\d*\.?\d+m?s|ease(?:-in)?(?:-out)?|linear)\s*)+(?=[;"'}]|$)/gm,
    bad: ['class="transition-all"', 'class="transition-[all]"', "transition: all 0.2s;", "transition: 0.2s ease;"],
    good: ['class="transition-colors"', "transition: opacity 0.2s ease;"],
  },
  {
    id: "outline-none",
    // Tailwind's outline-none also unsets the outline style, so focus-visible:outline-2 after it draws nothing.
    fix: "Keep a visible focus style: drop outline-none, or add focus-visible:ring-2 to the same element.",
    find: /\boutline-(?:none|hidden|0)(?![\w.-])|\boutline:\s*(?:none\b|0(?![\w.]))/g,
    unless: /focus(?:-visible|-within)?:(?:underline|outline-solid|(?:ring|border|bg)(?!-(?:offset-)?(?:0|none|transparent)(?![\w.]))(?![\w]))|box-shadow:(?!\s*none)|tabindex=(?:"-1"|'-1'|\{-1\})/,
    scope: around,
    bad: ['class="outline-none"', "outline: none;", 'class="outline-none focus-visible:ring-0"', '<a class="outline-none">a</a><a class="focus-visible:ring-2">b</a>'],
    good: ['class="outline-none focus-visible:ring-2"', 'class="outline-offset-2 focus-visible:outline-2"', '<h1 tabindex="-1" class="outline-none">'],
  },
  {
    id: "no-zoom",
    fix: "Remove user-scalable=no and a maximum-scale under 2: people must be able to zoom.",
    find: /user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*(?:[01](?:\.\d*)?|\.\d+)(?![\d.])/g,
    bad: ['content="width=device-width, user-scalable=no"', 'content="maximum-scale=1"'],
    good: ['content="width=device-width, initial-scale=1"', 'content="maximum-scale=5"'],
  },
  {
    id: "positive-tabindex",
    // Biome only sees the quoted form.
    fix: "Use tabindex 0 or -1, and let the document order set the Tab order.",
    find: /\btabindex=(?:\{\s*|["'])?[1-9]/gi,
    bad: ["<div tabindex={1}>", '<div tabindex="2">'],
    good: ["<div tabindex={0}>", '<div tabindex="-1">'],
  },
  {
    id: "paste",
    fix: "Don't intercept paste; validate the value after it arrives.",
    find: /\bon:?paste\b|addEventListener\(\s*["']paste["']/g,
    bad: ["<Input onpaste={(e) => e.preventDefault()} />", 'el.addEventListener("paste", stop)'],
    good: ["<Input oninput={check} />"],
  },
  {
    id: "input-name",
    fix: "Give the text input a name.",
    files: MARKUP_FILE,
    find: TEXT_INPUT,
    unless: new RegExp(String.raw`\sname=(?!""|'')|\{name\}|${NOT_TEXT}`),
    bad: ['<Input autocomplete="off" />', '<Input name="" />', "<Input onblur={() => { if (a) { track({ b: { c } }); } }} />"],
    good: ["<Input\n\t{name}\n\tonblur={() => { a = { b }; }}\n/>", '<Input type="checkbox" />'],
  },
  {
    id: "input-autocomplete",
    fix: 'Set autocomplete ("email", "name", or "off").',
    files: MARKUP_FILE,
    find: TEXT_INPUT,
    unless: new RegExp(String.raw`\sautocomplete=|\{autocomplete\}|${NOT_TEXT}`),
    bad: ['<Input name="email" />', "<Textarea name={key} />"],
    good: ['<Input name="email" autocomplete="email" />'],
  },
  {
    id: "disabled-action",
    fix: "Leave the button enabled and show what is wrong on press; disable only while a request runs (disabled={pending}).",
    files: MARKUP_FILE,
    find: disabledActions,
    bad: [
      '<Button type="submit" disabled={!valid}>',
      "<Button onclick={() => go()} disabled>",
      "<Button disabled={pending || !isValid}>",
      "<Button disabled={!ok}>",
      '<Button disabled={form.email === ""}>',
      "<Button disabled={count === 0}>",
      "<Button disabled={true}>",
    ],
    good: ['<Button class="disabled:opacity-50" onclick={go}>', "<Button disabled={pending}>", "<Button disabled={form.submitting}>", '<Button title="x disabled y">'],
  },
  {
    id: "ui-sdk-web-css",
    fix: "Style UI SDK parts with the site tokens; web.css is its own theme.",
    find: /@ui-sdk\/[\w-]+\/[\w./-]*web\.css/g,
    bad: ['@import "@ui-sdk/svelte/web.css";', 'import "@ui-sdk/core/web.css";'],
    good: ['@import "@ui-sdk/core/layer.css";'],
  },
];

function check(rule: Rule, path: string, text: string): string[] {
  if (rule.files && !rule.files.test(path)) return [];
  const lines = text.split("\n");
  const ignore = new RegExp(String.raw`guard-ignore ${rule.id}: \w`);
  const code = rule.skip ? blank(text, rule.skip) : text;
  const found = typeof rule.find === "function" ? rule.find(code) : [...code.matchAll(rule.find)];
  const problems = found.flatMap((match) => {
    const line = lineAt(text, match.index);
    if (rule.unless?.test(rule.scope?.(text, match) ?? match[0]) || ignore.test(`${lines[line - 2]}\n${lines[line - 1]}`)) return [];
    return [`src/${path}:${line} [${rule.id}] ${rule.fix}`];
  });
  // One line is one report, however often it matches.
  return [...new Set(problems)];
}

describe.each(rules)("$id", (rule) => {
  it("holds in our code", () => {
    expect(
      Object.entries(ours).flatMap(([path, text]) => check(rule, path, text)),
      `To allow one, put "guard-ignore ${rule.id}: <reason>" in a comment on or directly above the line`,
    ).toStrictEqual([]);
  });
  it("fails on bad samples only", () => {
    for (const sample of rule.bad) {
      expect(check(rule, "components/X.svelte", sample), sample).toHaveLength(1);
      expect(check(rule, "components/X.svelte", `{/* guard-ignore ${rule.id}: why */}\n${sample}`).filter((p) => p.includes(":2 ")), sample).toHaveLength(0);
    }
    for (const sample of rule.good) expect(check(rule, "components/X.svelte", sample), sample).toHaveLength(0);
  });
});

const HOME = "pages/[...locale]/index.astro";
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["'](?<spec>(?:@\/|\$lib\/|\.{1,2}\/)[^"']+)["']/g;
const ISLAND = /\sclient:(?:load|idle|visible|media|only)\b/g;

/** The file an import names, if it is one of these. */
function resolve(files: Files, from: string, spec: string): string | undefined {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith("$lib/") ? `lib/${spec.slice(5)}` : posix.join(posix.dirname(from), spec);
  // A kit import may say index.js for index.ts.
  return [base, `${base}.astro`, `${base}.svelte`, `${base}.ts`, `${base}/index.ts`, base.replace(/\.js$/, ".ts")].find((path) => path in files);
}

/** A run-time import of Svelte or of a component: in code the browser runs, that is the framework shipped. */
const FRAMEWORK = /(?:\bfrom|\bimport)\s*\(?\s*["'](?:svelte(?:\/[^"']*)?|[^"']+\.svelte)["']/g;
const SCRIPT = /<script\b(?![^>]*\bis:inline\b)[^>]*?(?:\/>|>[\s\S]*?<\/script>)/g;
const SCRIPT_SRC = /<script\b[^>]*\ssrc=(?=["'](?:@\/|\.{1,2}\/))/g;

/**
 * Every `client:` directive in anything the entry imports, however far down, and every script of theirs that pulls in
 * Svelte itself. In an .astro file only its <script> runs in the browser; a file a script imports runs there whole.
 */
function islands(files: Files, entry: string): string[] {
  const queue = new Map([[`server ${entry}`, { path: entry, client: false }]]);
  const found = new Set<string>();
  for (const { path, client } of queue.values()) {
    const text = blank(files[path] ?? "", /\{\/\*[\s\S]*?\*\/\}/g);
    const report = (index: number) => found.add(`src/${path}:${lineAt(text, index)}`);
    for (const { index } of text.matchAll(ISLAND)) report(index);
    // Where the browser's code is: all of a file a script imported, else the <script> blocks of an .astro file.
    const blocks = path.endsWith(".astro") ? Array.from(text.matchAll(SCRIPT), ({ 0: block, index }) => [index, index + block.length] as const) : [];
    const runs = (index: number) => client || blocks.some(([from, to]) => index >= from && index < to);
    for (const { index } of text.matchAll(FRAMEWORK)) {
      if (runs(index) && !text.slice(text.lastIndexOf("import", index), index).startsWith("import type")) report(index);
    }
    // `<script src="...">` imports its file too.
    for (const { groups: { spec = "" } = {}, index } of text.replace(SCRIPT_SRC, "<script import ").matchAll(IMPORT)) {
      const next = resolve(files, path, spec);
      if (next) queue.set(`${runs(index) ? "client" : "server"} ${next}`, { path: next, client: runs(index) });
    }
  }
  return [...found];
}

describe("home page", () => {
  const files = { ...ours, ...vendored };

  it("ships no island", () => {
    expect(HOME in files).toBe(true);
    expect(islands(files, HOME), "The home page ships no framework JavaScript: render it in Astro, or use a plain script").toStrictEqual([]);
  });

  it("follows imports to find one", () => {
    const sample = {
      "pages/a.astro": 'import L from "@/layouts/L.astro";',
      "layouts/L.astro": 'import B from "$lib/b";',
      "lib/b/index.ts": 'export { default } from "./B.astro";',
      "lib/b/B.astro": "<X client:load />",
      "pages/other.astro": "<X client:idle />",
    };
    expect(islands(sample, "pages/a.astro")).toStrictEqual(["src/lib/b/B.astro:1"]);
  });

  it("finds Svelte mounted from a plain script", () => {
    const sample = {
      "pages/a.astro": '---\nimport Z from "@/c/Z.svelte";\n---\n<Z />\n<script>import "@/s/motion";</script>',
      "s/motion.ts": 'import "./zz";',
      "s/zz.ts": 'import { mount } from "svelte";\nimport Z from "@/c/Z.svelte";\nimport type { Snippet } from "svelte";',
      "c/Z.svelte": '<script>import { onMount } from "svelte";</script>',
    };
    expect(islands(sample, "pages/a.astro")).toStrictEqual(["src/s/zz.ts:1", "src/s/zz.ts:2", "src/c/Z.svelte:1"]);
    expect(islands({ "p.astro": "{/* no client:load here */}" }, "p.astro")).toStrictEqual([]);
  });
});

/** Only quoted module paths after from or import, so a comment naming a folder doesn't count. */
const KIT_IMPORT = /(?:from|import)\s*\(?\s*["'][^"']*components\/ui\/(?<folder>[\w-]+)/g;
/** Kit folders also import their siblings relatively. */
const SIBLING_IMPORT = /(?:from|import)\s*\(?\s*["'](?:[^"']*components\/ui\/|\.\.\/)(?<folder>[\w-]+)/g;
const SOURCE_LINE = /^@source "\.\.\/lib\/components\/ui\/(?<folder>[\w-]+)";/gm;

/** Each kit folder we import, directly or through the kit, with the first place that asks for it. */
function kitInUse(code: Files, kit: Files): Map<string, string> {
  const used = new Map<string, string>();
  // Stylesheets name folders in @source lines, which are not imports.
  const queue = Object.entries(code).filter(([path]) => !path.endsWith(".css"));
  for (const [path, text] of queue) {
    for (const match of text.matchAll(path.startsWith("lib/components/ui/") ? SIBLING_IMPORT : KIT_IMPORT)) {
      const { folder = "" } = match.groups ?? {};
      if (!used.has(folder)) {
        used.set(folder, `src/${path}:${lineAt(text, match.index)}`);
        queue.push(...Object.entries(kit).filter(([file]) => file.startsWith(`lib/components/ui/${folder}/`)));
      }
    }
  }
  return used;
}

/** Tailwind scans only the kit folders global.css names. */
function sourceProblems(css: string, code: Files, kit: Files): string[] {
  const used = kitInUse(code, kit);
  const listed = new Set(Array.from(css.matchAll(SOURCE_LINE), ({ groups: { folder = "" } = {} }) => folder));
  const missing = [...used].filter(([folder]) => !listed.has(folder)).map(([folder, from]) => `add @source "../lib/components/ui/${folder}"; (imported at ${from})`);
  const stale = [...listed].filter((folder) => !used.has(folder)).map((folder) => `remove the @source for ui/${folder}: nothing imports it`);
  return [...missing, ...stale];
}

/** The names inside the `{a,b}` that follows `prefix` in one of cn's content globs. */
const braced = (prefix: string) =>
  cnOptions.content
    .find((glob) => glob.startsWith(`${prefix}{`))
    ?.slice(prefix.length + 1)
    .split("}")[0]
    ?.split(",")
    .sort();

describe("class scanning", () => {
  const css = read("styles/global.css");
  const sources = (pattern: RegExp) => Array.from(css.matchAll(pattern), ({ groups: { folder = "" } = {} }) => folder).sort();

  it("has an @source line for each kit folder in use, and no other", () => {
    expect(sourceProblems(css, ours, vendored), "src/styles/global.css").toStrictEqual([]);
    const kit = { "lib/components/ui/a/a.svelte": 'import B from "../b/index.js";', "lib/components/ui/b/index.ts": "" };
    const code = { "pages/x.astro": 'import A from "$lib/components/ui/a";', "lib/z.ts": "// Like components/ui/c." };
    expect(sourceProblems('@source "../lib/components/ui/c";', code, kit)).toHaveLength(3);
  });

  it("gives cn the same folders as Tailwind", () => {
    expect(braced("src/lib/components/ui/"), "cn.options.mjs").toStrictEqual(sources(SOURCE_LINE));
    expect(braced("src/"), "cn.options.mjs").toStrictEqual(sources(/^@source "\.\.\/(?<folder>[\w-]+)";/gm));
  });
});

const VENDORED_GROUP = /^lib\/(?:components\/ui\/[^/]+|hooks|[^/]+)/;

/** One hash per vendored folder or file, over file names and contents. */
function checksums(files: Files): string {
  const groups = new Map<string, ReturnType<typeof createHash>>();
  for (const [path, text] of Object.entries(files)) {
    const group = VENDORED_GROUP.exec(path)?.[0] ?? path;
    const hash = groups.get(group) ?? createHash("sha256");
    groups.set(group, hash.update(`${path}\0${text}\0`));
  }
  return [...groups].map(([group, hash]) => `${hash.digest("hex")}  ${group}\n`).join("");
}

describe("vendored code", () => {
  it("is as it was added", async () => {
    await expect(
      checksums(vendored),
      "Vendored files changed. Restyle through global.css tokens; after a deliberate kit update run: bun run test -u",
    ).toMatchFileSnapshot("vendored.sha256");
    expect(checksums({ "lib/utils.ts": "a" })).not.toBe(checksums({ "lib/utils.ts": "b" }));
  });
});

describe("tool settings", () => {
  it("compiles our components in runes mode, and leaves packages alone", () => {
    const legacy = "<script>export let a;</script>{a}";
    const build = (filename: string) => () => compile(legacy, { ...svelteConfig.compilerOptions, filename });
    expect(build("/repo/src/X.svelte")).toThrow("runes");
    expect(build("/repo/node_modules/pkg/X.svelte")).not.toThrow();
  });

  // Proves the Biome options are on: a config slip would otherwise pass silently. Runs on a copy of the config in a
  // temporary folder, because Biome reports nothing for stdin.
  it("has Biome report bad samples", { timeout: 30_000 }, () => {
    const samples = [
      ["noRestrictedElements", "a.svelte", "<button type='button'>x</button>"],
      ["noRestrictedElements", "b.astro", "<input />"],
      ["noRestrictedElements", "e.astro", "<hr />"],
      ["noRestrictedImports", "c.ts", 'import "../x";'],
      ["noRestrictedImports", "d.ts", 'import "@ui-sdk/svelte";'],
    ] as const;
    const root = fileURLToPath(new URL("..", import.meta.url));
    const copy = mkdtempSync(`${tmpdir()}/guards-`);
    try {
      cpSync(`${root}biome.json`, `${copy}/biome.json`);
      mkdirSync(`${copy}/src/components`, { recursive: true });
      for (const [, file, sample] of samples) writeFileSync(`${copy}/src/components/${file}`, `${sample}\n`);
      const run = spawnSync(process.execPath, [`${root}node_modules/@biomejs/biome/bin/biome`, "lint", "--vcs-enabled=false", "--reporter=github"], {
        cwd: copy,
        encoding: "utf8",
      });
      const reported = run.stdout.split("\n");
      for (const [rule, file] of samples) {
        expect(reported.some((line) => line.includes(`/${rule},`) && line.includes(file)), `${rule} in ${file}`).toBe(true);
      }
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
