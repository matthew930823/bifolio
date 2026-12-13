import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
  turbopack: {
    resolveAlias: {
      canvas: { browser: './src/lib/pdf/empty-canvas-stub.ts' },
    },
  },
};

export default nextConfig;
