import Link from "next/link";
import { PublicBrand } from "./public-brand";

const footerLinks = [
  { href: "/privacidade", label: "Privacidade" },
  { href: "/termos", label: "Termos" },
  { href: "/contato", label: "Contato" },
];

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-background px-5 py-10 sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 md:flex-row md:items-center md:justify-between">
        <div className="space-y-3">
          <PublicBrand />
          <p className="max-w-md text-sm font-medium text-ink-tertiary">
            Plataforma web e PWA para personal trainers gerenciarem alunos, treinos,
            evolucao e financeiro em uma experiencia direta.
          </p>
        </div>
        <nav
          aria-label="Links institucionais"
          className="flex flex-wrap gap-x-6 text-sm font-bold text-ink-secondary"
        >
          {footerLinks.map((link) => (
            <Link
              className={`inline-flex min-h-11 items-center rounded-lg transition hover:text-brand-400 ${focus}`}
              href={link.href}
              key={link.href}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
