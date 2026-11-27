/** @type {import('next').NextConfig} */
const nextConfig = {
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
};

export default nextConfig;
