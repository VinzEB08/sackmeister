import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173, host: true },
  assetsInclude: ['**/*.glb'], // Kenney-Modelle, werden per ?inline als Data-URL eingebettet
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
