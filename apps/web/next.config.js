/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {},
  // Next 14's SWC minifier cannot parse the pdf.js worker (an ES module).
  // Next 15 fixes this and removes the option, so drop it on that upgrade.
  swcMinify: false,
  webpack: (config) => {
    // Required for pdfjs-dist / react-pdf to work in Next.js
    config.resolve.alias.canvas = false;
    config.resolve.alias.encoding = false;
    return config;
  },
};

module.exports = nextConfig;
