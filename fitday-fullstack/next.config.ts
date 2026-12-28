import type { NextConfig } from "next";

// Header di sicurezza per tutte le risposte. La CSP limita solo ciò che non serve all'app
// (incorporamento in altri siti, plugin, <base> e invio di form verso altri domini): script e stili restano liberi.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { remotePatterns: [] },
  devIndicators: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Le risposte delle API contengono dati personali e URL firmati: mai in cache condivise.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // Modello di scontorno: versionato con ?v= in cutout.worker.ts.
      { source: "/models/u2netp.onnx", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Copertina e stanze: il nome o l URL contiene una versione, quindi possono restare in cache a lungo.
      { source: "/hero/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/rooms/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Corpi dell avatar (GLB di Blender): l URL ha una versione (?v=), quindi possono restare in cache a lungo.
      { source: "/avatar/:file([a-z-]+).glb", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
