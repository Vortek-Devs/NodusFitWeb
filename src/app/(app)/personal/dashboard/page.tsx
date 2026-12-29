import { IconChartBar } from "@tabler/icons-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Dashboard | Nodus Fit",
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return (
    <section className="f3b1-page f3b1-dashboard space-y-6 max-lg:space-y-[22px]">
      <header className="max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-brand max-lg:text-[12px] max-lg:font-medium max-lg:normal-case max-lg:leading-4 max-lg:tracking-normal max-lg:text-ink-tertiary">
          Análises do espaço
        </p>
        <h1 className="mt-2 font-display text-3xl tracking-tight sm:text-4xl max-lg:mt-2 max-lg:text-[24px] max-lg:leading-[28px] max-lg:uppercase max-lg:tracking-normal">
          Dashboard
        </h1>
        <p className="mt-2 text-sm text-ink-secondary max-lg:mt-2.5 max-lg:leading-[17px]">
          Indicadores de evolução quando houver dados reais suficientes para sustentar a
          leitura.
        </p>
      </header>

      <section
        aria-labelledby="dashboard-empty-title"
        className="rounded-xl border border-border bg-surface p-6 shadow-card sm:p-8 max-lg:rounded-xl max-lg:px-6 max-lg:pb-3 max-lg:pt-5 max-lg:text-center"
      >
        <span className="f3b1-dashboard-icon grid size-11 place-items-center rounded-xl border border-brand-400/25 bg-brand-400/10 text-ink-brand max-lg:mx-auto max-lg:flex max-lg:size-[70px] max-lg:items-center max-lg:justify-center max-lg:rounded-full max-lg:border-0 max-lg:bg-hover">
          <IconChartBar aria-hidden="true" size={21} stroke={1.8} />
        </span>
        <h2
          className="mt-4 font-display text-xl tracking-normal max-lg:mt-4 max-lg:text-[20px] max-lg:leading-[28px] max-lg:uppercase max-lg:tracking-normal"
          id="dashboard-empty-title"
        >
          Ainda não há dados analíticos
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-secondary max-lg:mx-auto max-lg:mt-2 max-lg:max-w-[270px] max-lg:text-[13px] max-lg:leading-[17px]">
          Adesão, evolução e financeiro só aparecem aqui quando as fontes oficiais do
          Nodus fornecerem esses dados. Até lá, acompanhe sua carteira e o catálogo em
          Início — sem números de demonstração.
        </p>
        <Button
          asChild
          className="mt-5 max-lg:mt-3 max-lg:-mb-5 max-lg:flex max-lg:min-h-11 max-lg:w-full max-lg:rounded-[10px] max-lg:text-[15px] max-lg:font-extrabold"
        >
          <Link href="/personal">Ir para Início</Link>
        </Button>
      </section>
    </section>
  );
}
