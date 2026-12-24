import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const port = loadEnv('', process.cwd(), 'PORT').PORT || '3000';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': `http://localhost:${port}` } },
});
