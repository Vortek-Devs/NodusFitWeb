import Link from "next/link";

export function PublicBrand() {
  return (
    <Link
      className="flex min-h-11 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      href="/"
      aria-label="Nodus Fit"
    >
      <span className="grid size-10 place-items-center rounded-lg bg-brand-400 text-sm font-extrabold text-on-brand">
        NF
      </span>
      <span className="font-display text-xl tracking-wide text-ink-primary">
        NODUS <span className="text-brand-400">FIT</span>
      </span>
    </Link>
  );
}
