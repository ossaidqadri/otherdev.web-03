// Writes src/lib/cn-tables.ts without starting Vite, so typecheck works on a fresh clone. Run from astro/.
import { build } from "cn/build";
// biome-ignore lint/style/noRestrictedImports: the options sit beside astro.config.mjs, outside src and its alias.
import options from "../cn.options.mjs";

await build(options);
