/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Next.js 16 uses Turbopack by default. Heavy browser-only libraries are
  // dynamically imported in client components, so they never run during SSR.
  turbopack: {},
  // The /api/convert route runs lib/convert.js on the server. These packages
  // must load from node_modules at runtime instead of being bundled —
  // pdfjs-dist in particular resolves its worker relative to its real file
  // path and fails ("Setting up fake worker failed") when bundled.
  serverExternalPackages: ["pdfjs-dist", "mammoth", "xlsx", "jspdf", "jszip", "pdf-lib"],
};

export default nextConfig;
