import type { Metadata, Viewport } from "next";
import { Geist_Mono, Manrope } from "next/font/google";
import localFont from "next/font/local";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";
import { absoluteUrl, createJsonLd, serializeJsonLd, siteConfig } from "@/lib/seo";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const anton = localFont({
  src: "./fonts/anton-400.ttf",
  variable: "--font-anton",
  weight: "400",
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const jsonLd = serializeJsonLd(createJsonLd());

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: "Sulco FitApp | Plataforma para personal trainers",
    template: "%s | Sulco FitApp",
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [
    "Sulco FitApp",
    "personal trainer",
    "gestão de alunos",
    "treinos online",
    "PWA para personal",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: siteConfig.locale,
    url: "/",
    siteName: siteConfig.name,
    title: "Sulco FitApp | Plataforma para personal trainers",
    description: siteConfig.description,
    images: [
      {
        url: absoluteUrl("/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "Sulco FitApp",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sulco FitApp | Plataforma para personal trainers",
    description: siteConfig.description,
    images: [absoluteUrl("/opengraph-image")],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${manrope.variable} ${geistMono.variable} ${anton.variable} dark h-full antialiased`}
    >
      <body className="min-h-full">
        <script type="application/ld+json">{jsonLd}</script>
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  );
}
