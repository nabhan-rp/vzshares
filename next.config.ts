import type {NextConfig} from 'next';

const isCloudflareBuild =
  process.env.OPENNEXT_BUILD === '1' ||
  process.env.NEXT_PRIVATE_STANDALONE === 'true' ||
  process.env.CF_PAGES === '1' ||
  process.env.WORKERS_CI === '1';

const isSandboxEnv =
  !isCloudflareBuild &&
  Boolean(process.env.APPLET_ID || process.env.DISABLE_HMR === 'true' || process.env.K_SERVICE);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['*.run.app', 'localhost', '127.0.0.1'],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  ...(isCloudflareBuild ? { output: 'standalone' as const } : {}),
  transpilePackages: ['motion'],
  ...(isSandboxEnv
    ? {
        experimental: {
          webpackMemoryOptimizations: true,
          cpus: 1,
        },
      }
    : {}),
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
