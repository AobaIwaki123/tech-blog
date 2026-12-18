import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://blog.aooba.net',
  output: 'static',
  markdown: {
    shikiConfig: {
      theme: 'github-dark',
      wrap: true,
    },
  },
});
