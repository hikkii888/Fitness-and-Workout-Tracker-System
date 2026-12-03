import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mergeConfig } from 'vite';
import baseConfig from './vite.config.js';

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));
const adminRoot = fileURLToPath(new URL('./admin/', import.meta.url));

export default ({ command }) => mergeConfig(baseConfig, {
  root: adminRoot,
  envDir: frontendRoot,
  base: command === 'build' ? '/admin/' : '/',
  server: {
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: resolve(frontendRoot, 'dist', 'admin'),
    emptyOutDir: true,
  },
});
