// Checks the pages in a real browser, through the agent-browser CLI, against a server that is already running:
//   bun scripts/browser-check.ts [baseUrl]
// Functions passed to `evaluate` run inside the page, so they can't use anything declared out here.
import process from "node:process";

// Only what this script uses: the project has no Bun types.
declare const Bun: {
	which: (command: string) => string | null;
	sleep: (ms: number) => Promise<void>;
	spawn: (
		command: string[],
		options: { stdout: "pipe"; stderr: "pipe"; timeout: number },
	) => {
		stdout: ReadableStream<Uint8Array>;
		stderr: ReadableStream<Uint8Array>;
		exited: Promise<number>;
	};
};

const base = (process.argv[2] ?? "http://localhost:4321").replace(/\/$/, "");
const MISSING = "/no-such-page-for-browser-check";
const CASE_STUDY = "/work/narkins/";
/** One of each template. Add a new template here. */
const PAGES = ["/", "/work/", "/blog/", "/about/", "/approach/", "/services/", "/contact/", "/newsletter/", CASE_STUDY, "/blog/static-typing/", "/legals/privacy/", MISSING];
const RTL = ["/ar/", "/ar/contact/", "/ur/", "/ur/work/"];
/** Also audited at phone size: the templates whose phone layout differs most. */
const PHONE_PAGES = ["/", "/work/", "/contact/", CASE_STUDY, "/ar/", "/ur/contact/"];
const WIDTHS = [320, 390, 768, 1440];
const WCAG = "wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa";
const PHONE = "iPhone 14";
const SESSIONS = 3;
const COMMAND_TIMEOUT = 40_000;
const SETTLE_TIMEOUT = 3000;
/** Tag Manager, Partytown and Sentry behave differently outside production, so their console lines are not ours. */
const THIRD_PARTY = /googletagmanager|google-analytics|partytown|sentry/i;

/**
 * Real failures that can't be fixed without changing how the site looks. An axe entry (`rule`) covers elements inside
 * `selector`, on the page at `path` in any language if one is given; the others match one reported `problem` of a check whose name contains `check`. An entry that no longer
 * happens fails the run.
 */
type Known = { why: string } & ({ rule: string; selector: string; path?: string } | { check: string; problem: RegExp });
const KNOWN: Known[] = [
	{ rule: "color-contrast", selector: ".opacity-40", why: "the design's faint secondary text" },
	{ rule: "color-contrast", selector: "[data-filter]", path: "/work/", why: "unpressed work filters are faint" },
	{ rule: "color-contrast", selector: "a.text-muted-foreground", path: MISSING, why: "the 404 page's muted link" },
	{ rule: "color-contrast", selector: "pre[data-language]", path: "/blog/static-typing/", why: "the code highlight theme's colours" },
	{ rule: "target-size", selector: "footer [data-copy]", why: "footer email and phone are 16px tall, 4px apart" },
	{ check: "/blog/ no horizontal overflow at 768", problem: /^page is 77\dpx/, why: "the featured post's cover column is fixed width" },
];
const seen = new Set<Known>();

const binary = Bun.which("agent-browser");
const server = await fetch(base).catch(() => null);
if (binary === null || !server?.ok) {
	console.log(binary ? `FAIL no server at ${base}: start it with "bun dev" in astro/` : "FAIL agent-browser is not installed");
	process.exit(1);
}

/** Narrowed by the check above, which functions declared below can't see. */
const command: string = binary;

interface Data {
	result?: unknown;
	messages?: { type: string; text: string }[];
	errors?: unknown[];
	violations?: { id: string; nodes: { target: unknown[]; html: string }[] }[];
}

type Browser = ReturnType<typeof browser>;

function browser(session: string) {
	async function run(...args: string[]): Promise<Data> {
		const child = Bun.spawn(
			[command, "--session", session, ...args, "--json"],
			{
				stdout: "pipe",
				stderr: "pipe",
				timeout: COMMAND_TIMEOUT,
			},
		);
		const [out, err] = await Promise.all([
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
			child.exited,
		]);
		// `batch` answers with a bare array.
		const reply = JSON.parse(
			out === "" ? JSON.stringify({ success: false, error: err }) : out,
		);
		if (Array.isArray(reply)) {
			return {};
		}
		if (!reply.success) {
			throw new Error(`${args[0]}: ${reply.error}`);
		}
		return reply.data;
	}

	async function evaluate<T, A extends unknown[]>(
		fn: (...args: A) => T,
		...args: A
	): Promise<T> {
		const { result } = await run("eval", `(${fn})(...${JSON.stringify(args)})`);
		return result as T;
	}

	/** Scrolls the whole page, so islands that wait to be seen hydrate, then waits for them. */
	async function hydrate() {
		await evaluate(async () => {
			for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
				scrollTo({ top: y, behavior: "instant" });
				await new Promise((done) => setTimeout(done, 30));
			}
			scrollTo({ top: 0, behavior: "instant" });
		});
		// `client:media` islands for the other layout never hydrate.
		await run(
			"wait",
			"--fn",
			"!document.querySelector('astro-island[ssr]:not([client=media])')",
		);
	}

	async function visit(path: string) {
		// Through a blank page, so a change of hash alone still loads afresh.
		await run("open", "about:blank");
		await run("open", `${base}${path}`);
		await hydrate();
	}

	return { run, evaluate, visit };
}

/** Returns what is wrong; nothing wrong is a pass. */
type Check = (name: string, body: () => Promise<string[]>) => Promise<void>;
type Task = (page: Browser, check: Check) => Promise<void>;

/** Waits for the page to reach a value, since a key press and the repaint after it aren't one step. */
async function settles<T>(
	read: () => Promise<T>,
	wanted: T,
	what: string,
): Promise<string[]> {
	const deadline = Date.now() + SETTLE_TIMEOUT;
	let got = await read();
	while (JSON.stringify(got) !== JSON.stringify(wanted)) {
		if (Date.now() > deadline) {
			return [
				`${what}: wanted ${JSON.stringify(wanted)}, got ${JSON.stringify(got)}`,
			];
		}
		await Bun.sleep(100);
		got = await read();
	}
	return [];
}

/** One request per address, however many pages link to it. */
const answers = new Map<string, Promise<number>>();
const statusOf = (url: string) => {
	const known =
		answers.get(url) ??
		fetch(url, { redirect: "manual" }).then(
			({ status }) => status,
			() => 0,
		);
	answers.set(url, known);
	return known;
};

/** Tags of what a visitor can see and press. */
const CONTROLS = "a[href], button, input:not([type=hidden]), summary, [tabindex='0']";

const health =
	(path: string, device?: string): Task =>
	async (page, check) => {
		const where = `${path} (${device ?? "1440 wide"})`;
		await page.run("open", "about:blank");
		await (device ? page.run("set", "device", device) : page.run("set", "viewport", "1440", "900"));
		// Without motion, so nothing is audited halfway through a fade.
		await page.run("set", "media", "light", "reduced-motion");
		await page.run("errors", "--clear");
		await page.run("console", "--clear");
		await page.visit(path);
		await check(`${where} no page errors`, async () => {
			const { errors = [] } = await page.run("errors");
			return errors.map((error) => JSON.stringify(error)).filter((error) => !THIRD_PARTY.test(error));
		});
		await check(`${where} no console errors or hydration warnings`, async () => {
			const { messages = [] } = await page.run("console");
			return (
				messages
					.filter(({ type, text }) => (type === "error" || /hydrat/i.test(text)) && !THIRD_PARTY.test(text))
					// The browser's own line for the 404 page's status.
					.filter(({ text }) => !(path === MISSING && text.includes("status of 404")))
					.map(({ text }) => text)
			);
		});
		await check(`${where} no missing images`, () =>
			page.evaluate(() =>
				[...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => `${image.getAttribute("src")} did not load`),
			),
		);
		if (!device) {
			await check(`${where} no dead or redirecting links`, async () => {
				const links = await page.evaluate(() => [
					...new Set(
						[...document.querySelectorAll<HTMLAnchorElement>("a[href]")]
							// A link into the same page needs no request, and on the 404 page it would answer 404.
							.filter((link) => link.origin === location.origin && link.pathname !== location.pathname)
							.map((link) => link.pathname + link.search),
					),
				]);
				const found = await Promise.all(
					links.map(async (link) => {
						// The host answers a page address without its slash with a redirect; the dev server doesn't.
						if (!/(?:\/|\.\w+)(?:\?.*)?$/.test(link)) return [`${link} lacks its trailing slash`];
						const status = await statusOf(`${base}${link}`);
						return status === 200 ? [] : [`${link} answered ${status || "nothing"}`];
					}),
				);
				return found.flat();
			});
		}
		await page.run("wait", "--fn", "document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity)");
		await check(`${where} axe WCAG 2.2 AA`, async () => {
			const { violations = [] } = await page.run("a11y", "--tags", WCAG);
			const found: string[] = [];
			for (const { id, nodes } of violations) {
				for (const { target, html } of nodes) {
					// The dev server's toolbar is not part of the site.
					if (String(target[0]).startsWith("astro-dev")) continue;
					const english = path.replace(/^\/(?:ar|ur)\//, "/");
					const candidates = KNOWN.filter((entry) => "rule" in entry && entry.rule === id && (entry.path === undefined || entry.path === english));
					const index = await page.evaluate(
						(element, selectors) => selectors.findIndex((selector) => document.querySelector(element)?.closest(selector)),
						String(target[0]),
						candidates.map((entry) => ("selector" in entry ? entry.selector : "")),
					);
					const known = candidates[index];
					if (known) seen.add(known);
					else found.push(`${id} at ${target.join(" ")} ${html.slice(0, 80)}`);
				}
			}
			return found;
		});
	};

const overflow =
	(path: string): Task =>
	async (page, check) => {
		await page.run("open", "about:blank");
		for (const width of WIDTHS) {
			await page.run("set", "viewport", String(width), "900");
			await page.visit(path);
			await check(`${path} no horizontal overflow at ${width}`, async () => {
				const [wide, room] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
				return (wide ?? 0) > width || (wide ?? 0) > (room ?? 0) ? [`page is ${wide}px wide in ${room}px`] : [];
			});
		}
		if (RTL.includes(path)) {
			await check(`${path} reads right to left`, async () => {
				const dir = await page.evaluate(() => document.documentElement.dir);
				return dir === "rtl" ? [] : [`dir is "${dir}"`];
			});
		}
	};

/**
 * The height a finger can hit, probed through the middle of each control, so an enlarging ::after counts.
 * Links inside a sentence are exempt (WCAG 2.5.8).
 */
const hitHeights = (page: Browser) =>
	page.evaluate((query) => {
		const out: { name: string; height: number }[] = [];
		for (const element of document.querySelectorAll<HTMLElement>(query)) {
			const inSentence = getComputedStyle(element).display === "inline" && (element.parentElement?.textContent?.trim().length ?? 0) > (element.textContent?.trim().length ?? 0);
			if (inSentence || element.closest("[inert]") || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
			element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
			const [box] = element.getClientRects();
			if (!box || box.width <= 1) continue;
			const x = box.x + box.width / 2;
			const middle = box.y + box.height / 2;
			const hits = (y: number) => element.contains(document.elementFromPoint(x, y));
			// Off screen or covered at its middle: nothing to measure here.
			if (!hits(middle)) continue;
			let top = 0;
			let bottom = 0;
			while (top < 48 && hits(middle - top - 1)) top += 1;
			while (bottom < 48 && hits(middle + bottom + 1)) bottom += 1;
			const name = (element.getAttribute("aria-label") || element.textContent || element.tagName).trim().slice(0, 40);
			out.push({ name, height: top + bottom + 1 });
		}
		return out;
	}, CONTROLS);

/** Controls under 48px: not a failure at the current design, listed for the owner. */
const under48 = new Set<string>();

const touch =
	(path: string): Task =>
	async (page, check) => {
		await page.run("open", "about:blank");
		await page.run("set", "device", PHONE);
		await page.run("set", "media", "light", "reduced-motion");
		await page.visit(path);
		await check(`${path} ${PHONE} controls are at least 24px`, async () => {
			const found = await hitHeights(page);
			for (const { name, height } of found) {
				if (height < 48) under48.add(`"${name}" ${height}px on ${path}`);
			}
			if (found.length === 0) return ["no controls found"];
			return found.filter(({ height }) => height < 24).map(({ name, height }) => `"${name}" is ${height}px`);
		});
	};

/** Tabs through the page: every visible control gets focus, and shows it. */
const tabbing =
	(path: string): Task =>
	async (page, check) => {
		await page.run("open", "about:blank");
		await page.run("set", "viewport", "1440", "900");
		// Reduced motion: nothing pins or replays under the keys.
		await page.run("set", "media", "light", "reduced-motion");
		await page.visit(path);
		const count = await page.evaluate((query) => {
			const reached = new Set<Element>();
			const unringed = new Set<string>();
			// Painted and read back, so two spellings of a colour compare equal.
			const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
			const rgba = (color: string) => {
				if (!paint) return [];
				paint.clearRect(0, 0, 1, 1);
				paint.fillStyle = color;
				paint.fillRect(0, 0, 1, 1);
				return [...paint.getImageData(0, 0, 1, 1).data];
			};
			addEventListener(
				"focusin",
				(event) => {
					const element = event.target as HTMLElement;
					// The dev server's toolbar is not part of the site.
					if (element.localName === "astro-dev-toolbar") return;
					reached.add(element);
					const { outlineStyle, outlineColor, boxShadow } = getComputedStyle(element);
					const name = (element.textContent || element.getAttribute("aria-label") || element.tagName).trim().slice(0, 40);
					if (outlineStyle === "none" && boxShadow === "none") unringed.add(`no ring on "${name}"`);
					if (boxShadow !== "none" || outlineStyle === "none") return;
					// A ring in the colour of what is behind it can't be seen. What is painted just outside its start edge is read,
					// so the header over the hero counts. Over an image, a video or a gradient only screenshots can tell.
					element.scrollIntoView({ block: "nearest", behavior: "instant" });
					const [box] = element.getClientRects();
					if (!box) return;
					for (const under of document.elementsFromPoint(box.left - 3, box.top + box.height / 2)) {
						if (element.contains(under)) continue;
						const { backgroundColor, backgroundImage } = getComputedStyle(under);
						if (backgroundImage !== "none" || under.matches("img, video, canvas, svg, svg *")) return;
						const behind = rgba(backgroundColor);
						if (behind[3] !== 255) continue;
						if (String(behind) === String(rgba(outlineColor))) unringed.add(`ring on "${name}" is the colour behind it`);
						return;
					}
				},
				true,
			);
			Object.assign(globalThis, { reached, unringed });
			return document.querySelectorAll(query).length;
		}, CONTROLS);
		await page.run("batch", ...new Array<string>(count + 2).fill("press Tab"));
		await check(`${path} keyboard: every control is reachable by Tab`, () =>
			page.evaluate((query) => {
				const { reached } = globalThis as unknown as { reached: Set<Element> };
				return [...document.querySelectorAll<HTMLElement>(query)]
					.filter((element) => element.tabIndex >= 0 && element.checkVisibility({ visibilityProperty: true }) && !element.closest("[inert]") && !element.matches(":disabled") && !reached.has(element))
					.map((element) => `Tab never reaches "${(element.getAttribute("aria-label") || element.textContent || element.tagName).trim().slice(0, 40)}"`);
			}, CONTROLS),
		);
		await check(`${path} keyboard: focus is visible`, () =>
			page.evaluate(() => [...(globalThis as unknown as { unringed: Set<string> }).unringed]),
		);
	};

/** Focuses the first match and presses the keys. */
async function press(page: Browser, selector: string, ...keys: string[]) {
	await page.run("focus", selector);
	for (const key of keys) await page.run("press", key);
}

const attribute = (page: Browser, selector: string, name: string) => () =>
	page.evaluate((query, wanted) => document.querySelector(query)?.getAttribute(wanted) ?? null, selector, name);

const menu: Task = async (page, check) => {
	await page.run("open", "about:blank");
	await page.run("set", "viewport", "390", "844");
	await page.visit("/");
	const open = () => page.evaluate(() => Boolean(document.querySelector("#menu:popover-open")));
	const button = "header [popovertarget=menu]";
	await check("phone menu: opens by Enter, closes by Escape", async () => {
		await press(page, button, "Enter");
		const opened = await settles(open, true, "menu open");
		await page.run("press", "Escape");
		return [...opened, ...(await settles(open, false, "menu open"))];
	});
	await check("phone menu: closes when Tab leaves it", async () => {
		await press(page, button, "Enter");
		const opened = await settles(open, true, "menu open");
		await page.run("focus", "#menu ul li:last-child a");
		await page.run("press", "Tab");
		return [...opened, ...(await settles(open, false, "menu open"))];
	});
	await check("phone menu: closes on Shift+Tab back past its opener", async () => {
		await press(page, button, "Enter");
		const opened = await settles(open, true, "menu open");
		await page.run("press", "Shift+Tab");
		return [...opened, ...(await settles(open, false, "menu open"))];
	});
};

const controls: Task = async (page, check) => {
	await page.run("open", "about:blank");
	await page.run("set", "viewport", "1440", "900");
	await page.run("set", "media", "light", "reduced-motion");

	await page.visit("/work/");
	await check("/work/ keyboard: a filter presses and says how many", async () => {
		const filter = '[data-filter="Design"]';
		await press(page, filter, "Enter");
		const pressed = await settles(attribute(page, filter, "aria-pressed"), "true", "filter pressed");
		const said = await page.evaluate(() => document.querySelector("[data-filter-status]")?.textContent ?? "");
		return [...pressed, ...(/\d/.test(said) ? [] : [`status says "${said}"`])];
	});
	await check("/work/ keyboard: list view", async () => {
		await press(page, '[data-set-view="list"]', "Space");
		return settles(attribute(page, "[data-work-list]", "data-view"), "list", "view");
	});

	await page.visit("/contact/");
	await check("/contact/ keyboard: every question opens and closes", async () => {
		const count = await page.evaluate(() => {
			const found = document.querySelectorAll("[data-slot=accordion-trigger]");
			for (const [index, button] of found.entries()) button.setAttribute("data-check", String(index));
			return found.length;
		});
		const problems = count > 0 ? [] : ["no questions found"];
		for (let index = 0; index < count; index += 1) {
			const question = `[data-check="${index}"]`;
			await press(page, question, "Enter");
			problems.push(...(await settles(attribute(page, question, "aria-expanded"), "true", `question ${index + 1} open after Enter`)));
			await page.run("press", "Space");
			problems.push(...(await settles(attribute(page, question, "aria-expanded"), "false", `question ${index + 1} open after Space`)));
		}
		return problems;
	});
	await check("/contact/ keyboard: the quotes move and don't start by themselves with reduced motion", async () => {
		const quotes = "[data-slot=carousel]";
		const shown = attribute(page, `${quotes} [data-active]`, "aria-label");
		await page.run("scrollintoview", quotes);
		const first = await shown();
		await press(page, `${quotes} [data-slot=carousel-next]`, "Enter");
		const moved = await settles(async () => (await shown()) !== first, true, "next quote shown");
		await press(page, `${quotes} [data-slot=carousel-previous]`, "Enter");
		const back = await settles(shown, first, "quote after Previous");
		return [...((await attribute(page, quotes, "data-playing")()) === null ? [] : ["playing"]), ...moved, ...back];
	});

	await page.visit("/about/");
	await check("/about/ header follows the page with reduced motion", async () => {
		const theme = attribute(page, "html", "data-nav-theme");
		const top = await theme();
		await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
		return settles(async () => (await theme()) !== top, true, "header changed over the footer");
	});

	await page.visit(CASE_STUDY);
	await check("case study keyboard: Read more opens and closes the write-up", async () => {
		const toggle = "[data-slot=collapsible] button[aria-expanded]";
		await press(page, toggle, "Enter");
		const opened = await settles(attribute(page, toggle, "aria-expanded"), "true", "open");
		await page.run("press", "Enter");
		return [...opened, ...(await settles(attribute(page, toggle, "aria-expanded"), "false", "open"))];
	});

	for (const [path, forward] of [
		["/", "ArrowRight"],
		["/ar/", "ArrowLeft"],
	] as const) {
		await page.visit(path);
		await check(`${path} keyboard: arrow key moves the process cards`, async () => {
			const track = () => page.evaluate(() => (document.querySelector<HTMLElement>("[data-process-viewport] > ul")?.style.transform ?? "") !== "");
			// Embla starts once the carousel is near.
			await page.run("scrollintoview", "[data-process-viewport]");
			await Bun.sleep(500);
			await press(page, "[data-process-viewport]", forward);
			return settles(track, true, "cards moved");
		});
	}
};

const home: Task = async (page, check) => {
	await page.run("open", "about:blank");
	for (const path of ["/", "/ar/", "/ur/"]) {
		await page.visit(path);
		await check(`${path} loads no astro-island`, async () => {
			const count = await page.evaluate(() => document.querySelectorAll("astro-island").length);
			return count === 0 ? [] : [`${count} islands`];
		});
	}
};

const headings =
	(path: string, device?: string): Task =>
	async (page, check) => {
		await page.run("open", "about:blank");
		await (device ? page.run("set", "device", device) : page.run("set", "viewport", "1440", "900"));
		await page.run("set", "media", "light", "reduced-motion");
		await page.visit(path);
		await check(`${path} reduced motion shows every heading (${device ?? "1440 wide"})`, () =>
			page.evaluate(() => {
				const found = [...document.querySelectorAll("main :is(h1, h2):not(.sr-only)")].filter((heading) => heading.checkVisibility());
				if (found.length === 0) return ["no headings found"];
				return found.flatMap((heading) => {
					const name = heading.textContent?.trim() ?? "";
					heading.scrollIntoView({ block: "center", behavior: "instant" });
					const [box] = heading.getClientRects();
					// What is painted at its first letter must be the heading: not hidden, clipped or covered.
					const top = box && document.elementFromPoint(box.x + 8, box.y + box.height / 2);
					const words = [...heading.querySelectorAll("[data-word]")];
					const faded = words.some((word) => getComputedStyle(word).opacity === "0");
					return !faded && heading.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && heading.contains(top ?? null) ? [] : [`"${name}" can't be seen`];
				});
			}),
		);
	};

const notFound: Task = async (_page, check) => {
	await check("missing address answers 404", async () => {
		const { status } = await fetch(`${base}${MISSING}`);
		return status === 404 ? [] : [`status ${status}`];
	});
};

// Longest first, so the sessions finish close together.
const tasks: [name: string, task: Task][] = [
	["controls", controls],
	...["/", "/work/", "/contact/", CASE_STUDY].map((path): [string, Task] => [`tabbing ${path}`, tabbing(path)]),
	...PAGES.map((path): [string, Task] => [`health ${path}`, health(path)]),
	...RTL.filter((path) => !PHONE_PAGES.includes(path)).map((path): [string, Task] => [`health ${path}`, health(path)]),
	...PHONE_PAGES.map((path): [string, Task] => [`health ${path} ${PHONE}`, health(path, PHONE)]),
	...[...PAGES, ...RTL].map((path): [string, Task] => [`overflow ${path}`, overflow(path)]),
	...PHONE_PAGES.map((path): [string, Task] => [`touch ${path}`, touch(path)]),
	["menu", menu],
	["home", home],
	...["/", "/about/", "/approach/"].flatMap((path): [string, Task][] => [
		[`headings ${path}`, headings(path)],
		[`headings ${path} ${PHONE}`, headings(path, PHONE)],
	]),
	["not found", notFound],
];

const running = new Set<string>();
const close = async (session: string) => {
	await browser(session).run("close");
	running.delete(session);
};
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, async () => {
		await Promise.allSettled([...running].map(close));
		process.exit(1);
	});
}

let failed = 0;
let passed = 0;
const report = (name: string, problems: string[]) => {
	const fresh = problems.filter((problem) => {
		const known = KNOWN.find((entry) => "check" in entry && name.includes(entry.check) && entry.problem.test(problem));
		if (known) seen.add(known);
		return !known;
	});
	if (fresh.length === 0) {
		passed += 1;
		console.log(problems.length === 0 ? `ok   ${name}` : `known ${name}`);
		return;
	}
	failed += 1;
	console.log(`FAIL ${name}: ${fresh.join("; ").replace(/\s+/g, " ")}`);
};
/** The results are held until the task is through, so one that is run again isn't counted twice. */
async function attempt(task: Task, session: string) {
	const results: [name: string, problems: string[]][] = [];
	const record: Check = async (name, body) => {
		results.push([name, await body().catch((error: Error) => [error.message])]);
	};
	let thrown: Error | undefined;
	running.add(session);
	try {
		await task(browser(session), record);
	} catch (error) {
		thrown = error as Error;
	} finally {
		await close(session).catch((error: Error) => results.push([`closing ${session}`, [error.message]]));
	}
	return { results, thrown };
}

const started = Date.now();
let next = 0;
await Promise.all(
	Array.from({ length: SESSIONS }, async (_, worker) => {
		// A fresh browser for each task: device and motion settings outlive a page.
		while (next < tasks.length) {
			const index = next;
			next += 1;
			const [name, task] = tasks[index] as [string, Task];
			const session = `browser-check-${process.pid}-${worker}-${index}`;
			let outcome = await attempt(task, session);
			// agent-browser itself fails now and then (a socket read), so a task that stopped short gets one more go.
			if (outcome.thrown) outcome = await attempt(task, `${session}-again`);
			for (const result of outcome.results) report(...result);
			if (outcome.thrown) report(`${name} could not run`, [outcome.thrown.message]);
		}
	}),
);

for (const entry of KNOWN.filter((known) => !seen.has(known))) {
	failed += 1;
	console.log(`FAIL a KNOWN failure no longer happens, remove it: ${entry.why}`);
}
for (const line of under48) console.log(`note under 48px: ${line}`);
console.log(`${passed} passed, ${failed} failed in ${Math.round((Date.now() - started) / 1000)}s`);
process.exit(failed > 0 ? 1 : 0);
