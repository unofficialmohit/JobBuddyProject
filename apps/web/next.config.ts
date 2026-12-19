import type { NextConfig } from 'next';

const config: NextConfig = {
  // shared ships TypeScript source (types + zod schemas), compiled as part of this app
  transpilePackages: ['@jobbuddy/shared'],
  poweredByHeader: false,
  reactStrictMode: true,
  typedRoutes: true,
};

export default config;
