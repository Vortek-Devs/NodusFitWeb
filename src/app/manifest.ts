import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: "Sulco FitApp",
    description: siteConfig.description,
    // Identidade estável: o id efetivo anterior era derivado de start_url "/" (https://<origem>/).
    id: "/",
    // O PWA instalado abre direto no Acesso do PWA (/acesso-pwa); instalações antigas
    // que abrem "/" ou "/acesso" são levadas para lá pelo compat standalone.
    start_url: "/acesso-pwa",
    lang: "pt-BR",
    scope: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      {
        src: "/brand/pwa-icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/pwa-icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/pwa-maskable-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
