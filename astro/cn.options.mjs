// What cn fits its merge table to (src/lib/cn-tables.ts). Read by the Vite plugin and by scripts/cn-tables.ts.
// Same folders as the @source lines in src/styles/global.css; src/guards.test.ts holds them together.
export default {
  content: [
    "src/{pages,components,layouts,scripts}/**/*.{astro,svelte,ts}",
    "src/lib/components/ui/{accordion,badge,button,card,checkbox,collapsible,input,label,separator}/**/*.{svelte,ts}",
  ],
  out: "src/lib/cn-tables.ts",
};
