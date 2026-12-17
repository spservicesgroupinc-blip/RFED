import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      server: {
        port: 3016,
        host: '127.0.0.1',
        strictPort: true,
      },
      optimizeDeps: {
        esbuildOptions: { tsconfig: fileURLToPath(new URL('./tsconfig.json', import.meta.url)) },
      },
      plugins: [react()],
      resolve: {
        alias: {
          '@': fileURLToPath(new URL('.', import.meta.url)),
        }
      }
    };
});
