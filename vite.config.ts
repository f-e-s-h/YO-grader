import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

// The React app lives in app/ (with its index.html); the build still goes to dist/, where the
// production server (dist/server.cjs) serves it from.
export default defineConfig({
  root: path.join(repoRoot, 'app'),
  publicDir: path.join(repoRoot, 'public'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@contract': path.join(repoRoot, 'shared/contract'),
      '@domain': path.join(repoRoot, 'shared/domain'),
    },
  },
  build: {
    outDir: path.join(repoRoot, 'dist'),
    emptyOutDir: true,
  },
});
