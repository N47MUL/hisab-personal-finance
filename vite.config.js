import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  build: {
    outDir: '../www',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020'
  },
  server: {
    port: 5173,
    host: true
  },
  test: {
    root: '.',
    include: ['tests/**/*.test.js'],
    environment: 'node'
  }
});
