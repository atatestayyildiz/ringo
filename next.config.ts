import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  // VPS (Docker) yayını için bağımsız sunucu paketi; Vercel bu ayarı yok sayar.
  output: "standalone",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Sıfırlama kodu URL'de gelir: dışarıya Referer sızmasın, sayfa önbelleğe alınmasın.
        source: "/sifre-sifirla/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        // Servis çalışanı hep güncel çekilsin; kapsamı kök olsun.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
