import type { NextConfig } from "next";

// Cache Components stays off: the page uses `export const dynamic = "force-dynamic"`,
// which Next.js does not support when Cache Components is enabled.
const nextConfig: NextConfig = {};

export default nextConfig;
