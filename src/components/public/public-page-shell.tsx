import type { ReactNode } from "react";
import { PublicFooter } from "./public-footer";
import { PublicHeader } from "./public-header";

type PublicPageShellProps = {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
};

export function PublicPageShell({
  eyebrow,
  title,
  description,
  children,
}: PublicPageShellProps) {
  return (
    <div className="min-h-screen bg-page text-ink-primary">
      <PublicHeader />
      <main className="px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-3xl">
          <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-ink-brand">
            {eyebrow}
          </p>
          <h1 className="mt-3 font-display text-4xl tracking-normal text-ink-primary sm:text-5xl">
            {title}
          </h1>
          <p className="mt-5 text-lg font-medium leading-8 text-ink-secondary">
            {description}
          </p>
          <div className="mt-10 space-y-8 text-base font-medium leading-7 text-ink-secondary [&_a]:font-bold [&_a]:text-brand-400 [&_a]:underline-offset-4 [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-offset-2 [&_a]:focus-visible:outline-focus-ring [&_a:hover]:underline [&_h2]:font-display [&_h2]:text-2xl [&_h2]:tracking-normal [&_h2]:text-ink-primary [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            {children}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
