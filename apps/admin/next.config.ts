import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@ruedalo/db', '@ruedalo/types'],
};

export default nextConfig;
