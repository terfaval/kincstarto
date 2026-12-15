import type { NextConfig } from "next";

const publishedPoseFiles = ["./data/content/yasuragi/poses.json", "./public/content/yasuragi/poses/*"];

const nextConfig: NextConfig = {
  reactCompiler: true,
  // fontkit loads its Unicode trie from a package-relative URL in Node.
  // Keep the server renderer external so Turbopack does not rewrite that URL.
  serverExternalPackages: ["fontkit", "unicode-properties"],
  // The standalone Asana reader validates the frozen catalogue and image hashes
  // from disk. These files are not visible to automatic tracing through lstat.
  outputFileTracingIncludes: {
    "/yasuragi/asanas": [
      "./data/content/yasuragi/poses.json",
      "./public/content/yasuragi/poses/*",
    ],
    "/admin/yasuragi/practices/v2": publishedPoseFiles,
    "/admin/yasuragi/practices/v2/detail/*": publishedPoseFiles,
    "/admin/yasuragi/practices/v2/preview/*": publishedPoseFiles,
    "/api/admin/yasuragi/authoring-kit/v2": publishedPoseFiles,
    "/api/admin/yasuragi/practices/v2": publishedPoseFiles,
    "/api/admin/yasuragi/practices/v2/authoring-preflight": publishedPoseFiles,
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
