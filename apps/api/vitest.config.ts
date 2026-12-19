import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tsconfigPaths({ projectDiscovery: 'lazy' })], // resolves @api/*, @core/*, … from tsconfig paths
  test: {
    environment: 'node',
    testTimeout: 30_000, // PGlite boot + bcrypt; Supabase round-trips
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
