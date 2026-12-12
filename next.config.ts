import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // fontkit loads its Unicode trie from a package-relative URL in Node.
  // Keep the server renderer external so Turbopack does not rewrite that URL.
  serverExternalPackages: ["fontkit", "unicode-properties"],
  // Sharp 0.35 loads libvips through dlopen; the native library must be traced explicitly.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@img/sharp-libvips-linux-x64/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "header",
            key: "accept",
            value: ".*text/html.*",
          },
        ],
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
