/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  images: {
    // Every image is served as-is (the standalone build has no sharp), so the
    // /_next/image optimizer stays off: it isn't needed and isn't exposed.
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'graph.microsoft.com' },
      { protocol: 'https', hostname: '*.amazonaws.com' },
    ],
  },
  experimental: {
    serverComponentsExternalPackages: ['@prisma/client'],
  },
  // Courses are called "series" now; old bookmarks and emailed links still land.
  async redirects() {
    return [
      { source: '/dashboard/:role(admin|hr|employee)/courses', destination: '/dashboard/:role/series', permanent: true },
      { source: '/dashboard/:role(admin|hr|employee)/courses/:path*', destination: '/dashboard/:role/series/:path*', permanent: true },
    ];
  },
};

export default nextConfig;
