import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        cms: resolve(import.meta.dirname, 'cms.html'),
        login: resolve(import.meta.dirname, 'login.html'),
      },
    },
  },
});
