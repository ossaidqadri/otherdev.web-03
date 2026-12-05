import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { file, glob } from "astro/loaders";

// Media lives on R2 and is referenced by absolute URL; width and height come from the
// upload record so layouts can reserve space before the image loads.
const image = z.object({
  // R2 URL, or a site path to a file in public/ (served as is, no resizing).
  // shortcut: public/ images skip Astro's resizing; move them to R2 under site/projects/<slug>/ when it's available.
  src: z.union([z.url(), z.string().startsWith("/")]),
  alt: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

// Exported once from the v2 site; edit the files directly from here on.
const projects = defineCollection({
  loader: glob({ base: "./src/content/projects", pattern: "*.md" }),
  schema: z.object({
    title: z.string(),
    year: z.number().int(),
    tags: z.array(z.enum(["Strategy", "Design", "Technology", "Experience"])).default([]),
    // Bare host or path as v2 stored it (e.g. "carwala.org"), or a full URL.
    link: z.string().optional(),
    downloadUrl: z.url().optional(),
    github: z.url().optional(),
    excerpt: z.string().optional(),
    cover: image,
    // Optional 4:5 image for the work grid card; without it the card crops the 16:9 cover.
    card: image.optional(),
    gallery: z.array(image).default([]),
  }),
});

const blog = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "*.md" }),
  schema: z.object({
    title: z.string(),
    excerpt: z.string().optional(),
    publishedAt: z.coerce.date(),
  }),
});

// Client logos for the home grid. `placeholder: true` marks stand-ins that must be replaced
// with otherdev's own clients before launch; the placeholder files live in the git-ignored
// public/clients/ folder.
const clients = defineCollection({
  loader: file("src/content/clients.json"),
  schema: z.object({
    name: z.string(),
    logo: z.string().startsWith("/"),
    // Shown at the bottom of the card on hover. Not filled in until otherdev supplies real categories.
    category: z.string().optional(),
    url: z.url().optional(),
    placeholder: z.boolean().default(false),
  }),
});

const link = z.object({ label: z.string(), href: z.string() });

// Copy that appears on every page: nav, footer, shared closing block and small UI strings.
// One file per locale, src/content/site/<locale>.json; the id is the locale code. A locale has pages once its file exists.
const site = defineCollection({
  loader: glob({ base: "./src/content/site", pattern: "*.json" }),
  schema: z.object({
    name: z.string(),
    // Default meta description, also the Organization description and the llms.txt summary.
    description: z.string(),
    // Meta description per page, keyed by route name (home, work, services, blog).
    seo: z.record(z.string(), z.string()),
    // <title> per page, keyed by route name (home, about, approach, contact, newsletter, services, work, blog, notFound).
    titles: z.record(z.string(), z.string()),
    nav: z.array(link),
    cta: link,
    pill: z.array(z.object({ label: z.string(), target: z.string() })),
    closing: z.object({ heading: z.string(), body: z.string(), button: link }),
    footer: z.object({
      cta: link,
      // `address` lines and `photo` show on /contact beside the office; the footer uses only city, clock, email and phone.
      offices: z.array(z.object({ city: z.string(), timezone: z.string(), email: z.string(), phone: z.string(), address: z.array(z.string()).default([]), mapUrl: z.url().optional(), photo: image.optional() })),
      legalLinks: z.array(link),
      social: z.array(link),
      legal: z.string(),
    }),
    ui: z.record(z.string(), z.string()),
  }),
});

// Per-page copy, one JSON file per page and locale in src/content/pages/<locale>/. The `page` field matches the
// file name; read a page through getPage() in src/lib/site.ts, which narrows to that page's shape.
const closing = z.object({ heading: z.string(), body: z.string(), button: link });
const pageSchemas = z.discriminatedUnion("page", [
  z.object({
    page: z.literal("home"),
    hero: z.object({ headline: z.string(), button: link, statement: z.string() }),
    clients: z.object({ heading: z.string() }),
    work: z.object({ heading: z.string(), all: link, featured: z.array(z.string()).min(1) }),
    process: z.object({
      heading: z.string(),
      steps: z.array(
        z.object({
          title: z.string(),
          body: z.string(),
          image: z.string(),
          // Season token the card turns on hover (--semantic-<tone>-weak-dark).
          tone: z.enum(["spring", "summer", "autumn", "winter"]),
        }),
      ),
    }),
    news: z.object({ heading: z.string(), all: link }),
    constellations: z.object({ heading: z.string(), body: z.string(), button: link }),
  }),
  z.object({
    page: z.literal("about"),
    heading: z.string(),
    body: z.string(),
    principlesHeading: z.string(),
    principles: z.array(z.object({ title: z.string(), body: z.string() })),
    teamHeading: z.string(),
    team: z.array(z.object({ name: z.string(), role: z.string(), photo: image, linkedin: z.url().optional(), email: z.string().optional(), bio: z.string().optional() })),
  }),
  z.object({
    page: z.literal("approach"),
    heading: z.string(),
    steps: z.array(z.object({ title: z.string(), body: z.string() })),
    projectsHeading: z.string(),
    closing,
  }),
  z.object({
    page: z.literal("newsletter"),
    heading: z.string(),
    body: z.string(),
    interestsLabel: z.string(),
    interests: z.array(z.string()),
    consent: z.string(),
    note: z.string(),
    fields: z.object({ firstName: z.string(), lastName: z.string(), email: z.string() }),
    // Link closing the consent line: "... Read our <Privacy Policy>."
    privacy: link,
    // Example text shown at 40% inside each field.
    examples: z.object({ firstName: z.string(), lastName: z.string(), email: z.string() }),
  }),
  z.object({
    page: z.literal("contact"),
    hero: z.object({ heading: z.string(), sub: z.string() }),
    // Meta description.
    body: z.string(),
    foundersHeading: z.string(),
    generalHeading: z.string(),
    // One row per way to reach the studio: a link, or a value the visitor can copy.
    general: z.array(z.object({ title: z.string(), note: z.string().optional(), link: link.optional(), copy: z.string().optional() })),
    // Label of each founder's profile link.
    linkedin: z.string(),
    // Client quotes under the logos; the block is left out while the list is empty. `href` is the project it came from.
    testimonials: z.array(z.object({ quote: z.string(), name: z.string(), role: z.string(), href: z.string().optional() })).default([]),
    faq: z.object({ heading: z.string(), sub: z.string(), items: z.array(z.object({ q: z.string(), a: z.string() })) }),
    closing: z.object({ heading: z.string(), body: z.string(), button: link }),
  }),
  z.object({
    page: z.literal("services"),
    hero: z.object({ heading: z.string(), sub: z.string() }),
    closing,
  }),
  z.object({ page: z.literal("work"), hero: z.object({ heading: z.string(), sub: z.string() }) }),
  z.object({ page: z.literal("blog"), hero: z.object({ heading: z.string(), sub: z.string() }) }),
  z.object({ page: z.literal("notFound"), heading: z.string(), link }),
]);
const pages = defineCollection({
  // Id is `<locale>/<page>` from the folder and the `page` field: the default id slugifies file names (notFound becomes notfound).
  loader: glob({ base: "./src/content/pages", pattern: "*/*.json", generateId: ({ entry, data }) => `${entry.split("/")[0]}/${data.page}` }),
  schema: pageSchemas,
});
// Service groups for /services, one file per locale (src/content/services/<locale>.json), id is the locale code.
const services = defineCollection({
  loader: glob({ base: "./src/content/services", pattern: "*.json" }),
  schema: z.object({
    groups: z.array(z.object({ id: z.string(), order: z.number().int(), title: z.string(), intro: z.string(), items: z.array(z.string()) })),
  }),
});

// Legal pages, one markdown file per page and locale in src/content/legal/<locale>/. The id is `<locale>/<slug>`.
const legal = defineCollection({
  loader: glob({ base: "./src/content/legal", pattern: "*/*.md", generateId: ({ entry }) => entry.replace(/\.md$/, "") }),
  schema: z.object({ title: z.string(), updated: z.coerce.date(), description: z.string().optional() }),
});

export const collections = { projects, blog, clients, site, pages, services, legal };
