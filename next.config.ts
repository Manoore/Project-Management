import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sample sheet was renamed; links saved before still download it.
  async redirects() {
    return [{ source: '/loomwork-project-sheet.xlsx', destination: '/planascend-project-sheet.xlsx', permanent: true }];
  },
  // The Azure deploy workflow sets NEXT_STANDALONE=1 to build a self-contained server in
  // .next/standalone, which App Service runs. Vercel and local runs keep the normal build.
  ...(process.env.NEXT_STANDALONE === '1' ? { output: 'standalone' as const } : {}),
  // Avoid concurrent static-output directory writes on Windows. Hosted Linux
  // builds retain Next's normal parallelism.
  ...(process.platform === 'win32' ? {
    experimental: { cpus: 1, staticGenerationMaxConcurrency: 1 },
  } : {}),
};

export default nextConfig;
