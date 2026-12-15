import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        const sourceId = warning.id || warning.loc?.file || '';
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE'
          && /node_modules[\\/]react-router(?:[\\/]|$)/.test(sourceId)
        ) {
          return;
        }
        warn(warning);
      },
    },
  },
});
