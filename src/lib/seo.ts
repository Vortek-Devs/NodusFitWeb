import type { Metadata } from "next";

export const siteConfig = {
  name: "Sulco FitApp",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://sulcofitapp.vercel.app",
  description:
    "Sulco FitApp: plataforma web e PWA para personal trainers gerenciarem alunos, treinos, evolução e financeiro em uma experiência direta.",
  locale: "pt_BR",
  contactEmail: "contato@vortek.dev",
};

type PageMetadataInput = {
  title: string;
  description: string;
  path: `/${string}` | "";
};

export function absoluteUrl(path = "") {
  return new URL(path, siteConfig.url).toString();
}

const OPEN_GRAPH_IMAGE_PATH = "/opengraph-image.png";
const OPEN_GRAPH_IMAGE_ALT = "Sulco FitApp - plataforma para personal trainers";

/**
 * Asset aprovado/autorizado em 21/12/2026 a partir de
 * `kit-paralelo/web/og-image-1200x630.png` (PNG 1200×630, RGB opaco).
 * `src/app/opengraph-image.png` é o arquivo de metadata do Next servido em
 * `/opengraph-image.png`; o alt acompanha `src/app/opengraph-image.alt.txt`.
 */
export const openGraphImage = {
  url: absoluteUrl(OPEN_GRAPH_IMAGE_PATH),
  width: 1200,
  height: 630,
  type: "image/png",
  alt: OPEN_GRAPH_IMAGE_ALT,
};

export function createPublicPageMetadata({
  title,
  description,
  path,
}: PageMetadataInput): Metadata {
  return {
    title: {
      absolute: title,
    },
    description,
    alternates: {
      canonical: path || "/",
    },
    openGraph: {
      title,
      description,
      url: path || "/",
      images: [openGraphImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [openGraphImage],
    },
  };
}

export function createJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": absoluteUrl("/#organization"),
        name: siteConfig.name,
        url: siteConfig.url,
        email: siteConfig.contactEmail,
        description: siteConfig.description,
        logo: absoluteUrl("/brand/sulco-fitapp-logo.png"),
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: siteConfig.contactEmail,
          availableLanguage: ["pt-BR"],
        },
      },
      {
        "@type": "WebSite",
        "@id": absoluteUrl("/#website"),
        name: siteConfig.name,
        url: siteConfig.url,
        description: siteConfig.description,
        inLanguage: "pt-BR",
        publisher: {
          "@id": absoluteUrl("/#organization"),
        },
      },
      {
        "@type": "SoftwareApplication",
        "@id": absoluteUrl("/#software"),
        name: siteConfig.name,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iOS, Android",
        url: siteConfig.url,
        description: siteConfig.description,
        offers: {
          "@type": "Offer",
          category: "SaaS",
          priceCurrency: "BRL",
          availability: "https://schema.org/PreOrder",
        },
        audience: {
          "@type": "Audience",
          audienceType: "Personal trainers, alunos e academias independentes",
        },
        publisher: {
          "@id": absoluteUrl("/#organization"),
        },
      },
    ],
  };
}

export function serializeJsonLd(data: ReturnType<typeof createJsonLd>) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
