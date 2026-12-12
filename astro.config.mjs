// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vue from '@astrojs/vue';
import svelte from '@astrojs/svelte';

import vercel from '@astrojs/vercel';

// https://astro.build/config
export default defineConfig({
  // 'static' (the default, stated here on purpose) pre-renders every page to
  // plain HTML at build time. Vercel serves the `dist/` folder as-is, so no
  // server adapter is needed. Islands still hydrate in the browser.
  output: 'static',

  integrations: [react(), vue(), svelte()],
  adapter: vercel(),
});