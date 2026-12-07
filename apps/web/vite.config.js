import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development the screens run on port 5173 and pass every /api request
// to the server on port 4000, so both look like one website.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
