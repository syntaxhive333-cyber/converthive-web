/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Next.js 16 uses Turbopack by default. Heavy browser-only libraries are
  // dynamically imported in client components, so they never run during SSR.
  turbopack: {},
};

export default nextConfig;
