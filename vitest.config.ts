import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], environment: 'node' } },
      { extends: true, test: { name: 'component', include: ['src/**/*.test.tsx'], environment: 'jsdom', setupFiles: ['tests/setup-dom.ts'] } },
      // Runs against the local Supabase stack only (see tests/integration/env.ts).
      { extends: true, test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], environment: 'node', testTimeout: 30000, hookTimeout: 30000 } },
    ],
  },
})
