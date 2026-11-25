import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dev = process.env.NODE_ENV !== 'production';

/**
 * Content Security Policy. Scripts and styles may be inline (Next.js injects inline
 * scripts; a nonce-based policy would be the next step), but only from this site. Fonts
 * come from Google Fonts, avatars from the sign-in providers and S3, and the video player
 * plays HLS through blob: URLs. No other site may frame these pages. form-action is left
 * open on purpose: single sign-on posts to the provider and Chrome applies it to redirects.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  // HTTPS only for a year, subdomains (staging) included. Ignored on plain-http localhost.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Reset and invite links carry a token in the URL: other sites only ever see our origin.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // This folder is the app, even with another lockfile at the repository root: keeps
  // server.js at the top of .next/standalone, where the Dockerfile runs it.
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  // Don't advertise the framework (and its version range) to every visitor.
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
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
  serverExternalPackages: ['@prisma/client'],
  experimental: {
    // Middleware runs on /api/backend/* (token refresh) and by default passes on only the
    // first 10MB of a request body, which cut every lesson-video upload short. Match the
    // backend's multipart limit (spring.servlet.multipart.max-request-size: 1024MB).
    middlewareClientMaxBodySize: '1024mb',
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
