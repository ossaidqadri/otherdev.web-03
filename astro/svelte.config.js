import { vitePreprocess } from '@astrojs/svelte';

export default {
	preprocess: vitePreprocess(),
	compilerOptions: {
		// Runes for our files only: packages may still be written in the old syntax.
		runes: ({ filename }) => !filename.includes('node_modules') || undefined,
	},
};
