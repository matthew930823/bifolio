import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const isStandalone = process.env.BIFOLIO_STANDALONE === '1';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  ...(isStandalone
    ? {
        output: 'standalone',
        outputFileTracingRoot: projectRoot,
        outputFileTracingExcludes: {
          '*': [
            'node_modules/@img/**',
            'node_modules/sharp/**',
            'node_modules/typescript/**',
          ],
        },
      }
    : {}),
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
