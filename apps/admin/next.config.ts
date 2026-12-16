import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@ruedalo/db', '@ruedalo/domain', '@ruedalo/types'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
