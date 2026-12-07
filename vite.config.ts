import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { syncPlugin } from './sync-plugin.ts';

export default defineConfig({
  plugins: [react(), syncPlugin()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
