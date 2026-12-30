import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { PWA_INSTALL_CAPTURE_SCRIPT } from "@/components/pwa/install/install-prompt-store";
import { buildPwaOpeningBootstrapScript } from "@/components/pwa/opening/opening-config";
import { PwaStandaloneCompat } from "@/components/pwa/opening/pwa-standalone-compat";
import { buildPwaStandaloneCompatScript } from "@/components/pwa/opening/standalone-compat";
import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";
import { ServiceWorkerUpdateNotice } from "@/components/pwa/service-worker-update-notice";
import { createJsonLd, openGraphImage, serializeJsonLd, siteConfig } from "@/lib/seo";
import "./globals.css";

const manrope = localFont({
  src: "./fonts/manrope-latin-variable.woff2",
  variable: "--font-manrope",
  weight: "400 800",
  display: "swap",
});

const anton = localFont({
  src: "./fonts/anton-400.ttf",
  variable: "--font-anton",
  weight: "400",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin-variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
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
  // PWA instalado no iOS: barra de status PRETA opaca ("black"): o iOS reserva uma faixa
  // preta no topo e começa o conteúdo abaixo dela — coerente com a marca e sem texto
  // branco sobre o tema claro da área do Aluno. "black-translucent" fazia o conteúdo
  // invadir a barra de status/notch em TODAS as rotas.
  appleWebApp: {
    capable: true,
    title: "Sulco FitApp",
    statusBarStyle: "black",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark light",
  // viewportFit "cover" mantém o env(safe-area-inset-bottom) usado pela barra inferior e
  // sidebar do app no iPhone standalone. No Safari iOS com cover (e em qualquer modo em
  // que a safe area de topo exista) o topo das superfícies fixas somam
  // env(safe-area-inset-top) — ver PersonalAppShell, PublicHeader, landing e /acesso.
  viewportFit: "cover",
};

const pwaOpeningBootstrap = buildPwaOpeningBootstrapScript();
const pwaStandaloneCompat = buildPwaStandaloneCompatScript();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      // O script inline de abertura adiciona data-pwa-opening antes da hidratação.
      suppressHydrationWarning
      className={`${manrope.variable} ${geistMono.variable} ${anton.variable} dark h-full antialiased`}
    >
      <body className="min-h-full">
        {/* Antes de qualquer pintura: no PWA instalado, / e /acesso caem em /acesso-pwa. */}
        <script>{pwaStandaloneCompat}</script>
        {/* Também nas navegações internas do Next (logout, volta da recuperação de senha). */}
        <PwaStandaloneCompat />
        {/* Antes de qualquer pintura: marca o PWA standalone em /acesso-pwa para a abertura cobrir o login. */}
        <script>{pwaOpeningBootstrap}</script>
        {/* Cedo, antes do React montar: guarda o beforeinstallprompt em /acesso e /acesso-pwa para o botão "Instalar app". */}
        <script>{PWA_INSTALL_CAPTURE_SCRIPT}</script>
        <script type="application/ld+json">{jsonLd}</script>
        <ServiceWorkerRegistration />
        {/* Aviso acessível de nova versão; só recarrega quando a pessoa aceita "Atualizar". */}
        <ServiceWorkerUpdateNotice />
        {children}
      </body>
    </html>
  );
}
