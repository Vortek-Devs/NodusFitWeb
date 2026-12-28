import Link from "next/link";
import { PublicBrand } from "./public-brand";

const navigationLinks = [
  { href: "/#produto", label: "Produto" },
  { href: "/#fluxo", label: "Como funciona" },
  { href: "/#precos", label: "Precos" },
];

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function PublicHeader() {
  return (
    // Primeiro bloco da página: no PWA instalado no iOS (viewportFit "cover") o topo soma a safe area.
    <header className="relative z-20 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex min-h-nav w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <PublicBrand />
        <nav
          aria-label="Navegacao principal"
          className="hidden items-center gap-7 text-sm font-semibold text-ink-tertiary md:flex"
        >
          {navigationLinks.map((link) => (
            <Link
              className={`inline-flex min-h-11 items-center rounded-lg transition hover:text-brand-400 ${focus}`}
              href={link.href}
              key={link.href}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <Link
          className={`inline-flex min-h-11 items-center justify-center rounded-pill border border-brand-400/35 px-4 text-sm font-bold text-brand-400 transition hover:bg-brand-400 hover:text-on-brand ${focus}`}
          href="/#precos"
        >
          Comecar
        </Link>
      </div>
    </header>
  );
}
