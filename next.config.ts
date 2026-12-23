import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One address for the browser: the session cookie and the form origin check belong to www (PANEL_URL).
  redirects: async () => [
    { source: "/:path*", has: [{ type: "host", value: "nuska.pl" }], destination: "https://www.nuska.pl/:path*", permanent: true },
  ],
};

export default nextConfig;
