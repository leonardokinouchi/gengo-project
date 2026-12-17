/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [{
      source: "/conexoes",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }];
  },
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
};

export default nextConfig;
