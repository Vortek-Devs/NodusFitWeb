import type { Metadata, Viewport } from "next";
import { Geist_Mono, Manrope } from "next/font/google";
import localFont from "next/font/local";
import { buildPwaOpeningBootstrapScript } from "@/components/pwa/opening/opening-config";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";
import { createJsonLd, openGraphImage, serializeJsonLd, siteConfig } from "@/lib/seo";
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
    images: [openGraphImage],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sulco FitApp | Plataforma para personal trainers",
    description: siteConfig.description,
    images: [openGraphImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
  // PWA instalado no iOS: título, modo standalone e barra de status clara sobre o
  // fundo preto do Acesso/abertura (black-translucent desenha o conteúdo atrás da barra;
  // o acesso e a abertura já têm fundo preto próprio).
  appleWebApp: {
    capable: true,
    title: "Sulco FitApp",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark light",
  // Habilita env(safe-area-inset-*) no iPhone standalone (barra inferior do app).
  viewportFit: "cover",
};

const pwaOpeningBootstrap = buildPwaOpeningBootstrapScript();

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
        {/* Antes de qualquer pintura: marca o PWA standalone em /acesso para a abertura cobrir o login. */}
        <script>{pwaOpeningBootstrap}</script>
        <script type="application/ld+json">{jsonLd}</script>
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  );
}
