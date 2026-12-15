import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, which Azure App Service runs with `node server.js`.
  // Vercel ignores this setting.
  output: 'standalone',
  // Avoid concurrent static-output directory writes on Windows. Hosted Linux
  // builds retain Next's normal parallelism.
  ...(process.platform === 'win32' ? {
    experimental: { cpus: 1, staticGenerationMaxConcurrency: 1 },
  } : {}),
};

export default nextConfig;
