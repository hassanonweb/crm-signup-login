import path from 'node:path';

import type { NextConfig } from 'next';

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The workspace root, where the lockfile and hoisted packages are.
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  headers: () =>
    // API responses already carry the API's own security headers.
    Promise.resolve([{ source: '/((?!api/).*)', headers: securityHeaders }]),
};

export default nextConfig;
