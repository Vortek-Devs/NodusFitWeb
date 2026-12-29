/**
 * Apresentação desktop (≥lg / 1024px) da área do Aluno — preserva a tela anterior
 * à F4b (main 36f06c0): cartão central "Olá, {nome}" no tema escuro global.
 * Em <lg vale a experiência móvel do PWA (StudentShell + tela Hoje).
 * Os dois blocos coexistem no HTML; as classes responsivas escolhem qual aparece
 * (sem JS o desktop continua vendo o cartão anterior).
 */
export function StudentDesktopHome({ name }: { name: string }) {
  return (
    <main
      className="hidden min-h-screen bg-background px-4 pt-[calc(3rem+env(safe-area-inset-top))] pb-12 sm:px-6 lg:block"
      data-student-desktop="hoje"
    >
      <section className="mx-auto max-w-3xl rounded-2xl border border-border bg-elevated p-6 shadow-card sm:p-8">
        <p className="text-sm font-semibold tracking-wide text-ink-brand">NODUS FIT</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-primary">Olá, {name}</h1>
        <p className="mt-3 text-ink-secondary">
          Seu acesso de aluno está ativo. Seus treinos aparecerão aqui quando estiverem
          disponíveis.
        </p>
      </section>
    </main>
  );
}

/**
 * Fallback desktop das rotas novas do Aluno (Histórico/Progresso), no mesmo
 * container do cartão anterior. Em <lg valem as telas móveis com abas.
 */
export function StudentDesktopUnavailable({
  description,
  title,
}: {
  description: string;
  title: string;
}) {
  return (
    <main
      className="hidden min-h-screen bg-background px-4 pt-[calc(3rem+env(safe-area-inset-top))] pb-12 sm:px-6 lg:block"
      data-student-desktop="unavailable"
    >
      <section className="mx-auto max-w-3xl rounded-2xl border border-border bg-elevated p-6 shadow-card sm:p-8">
        <p className="text-sm font-semibold tracking-wide text-ink-brand">NODUS FIT</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-primary">{title}</h1>
        <p className="mt-3 text-ink-secondary">{description}</p>
      </section>
    </main>
  );
}
