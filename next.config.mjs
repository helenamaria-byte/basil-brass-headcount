/** @type {import('next').NextConfig} */
const nextConfig = {
  // IMAP/SMTP/mail parsing libraries must run as plain Node modules, not bundled.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
  poweredByHeader: false,
  // Baked in at build time so /api/health shows exactly which commit is live.
  env: {
    BUILD_COMMIT_SHA: process.env.GITHUB_SHA || process.env.VERCEL_GIT_COMMIT_SHA || process.env.COMMIT_SHA || "",
  },
};

export default nextConfig;
