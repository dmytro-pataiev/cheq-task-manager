import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const { API_ORIGIN = 'http://127.0.0.1:3000' } = loadEnv(mode, '.', 'API_');
  const proxy = { '/tasks': API_ORIGIN, '/health': API_ORIGIN };
  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
  };
});
