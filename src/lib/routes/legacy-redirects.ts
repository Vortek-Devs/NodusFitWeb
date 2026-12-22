// Compatibilidade das URLs antigas do painel do personal e da área do aluno.
// Rotas explícitas vêm antes dos curingas de prefixo para que casos especiais
// (ex.: /exercicios/novo -> /personal/exercises/new) não caiam no wildcard.
// O Next preserva a query string automaticamente ao redirecionar.
export interface LegacyRedirect {
  readonly source: string;
  readonly destination: string;
  readonly permanent: boolean;
}

export const legacyRedirects: readonly LegacyRedirect[] = [
  { source: "/inicio", destination: "/personal", permanent: true },
  { source: "/dashboard", destination: "/personal/dashboard", permanent: true },
  { source: "/perfil", destination: "/personal/profile", permanent: true },
  { source: "/alunos", destination: "/personal/students", permanent: true },
  {
    source: "/alunos/:path*",
    destination: "/personal/students/:path*",
    permanent: true,
  },
  { source: "/exercicios", destination: "/personal/exercises", permanent: true },
  {
    source: "/exercicios/novo",
    destination: "/personal/exercises/new",
    permanent: true,
  },
  {
    source: "/exercicios/:path*",
    destination: "/personal/exercises/:path*",
    permanent: true,
  },
  { source: "/treinos", destination: "/personal/workouts", permanent: true },
  {
    source: "/treinos/novo",
    destination: "/personal/workouts/new",
    permanent: true,
  },
  {
    source: "/treinos/:path*",
    destination: "/personal/workouts/:path*",
    permanent: true,
  },
  { source: "/aluno", destination: "/student", permanent: true },
  {
    source: "/aluno/treino",
    destination: "/student/workout",
    permanent: true,
  },
  {
    source: "/aluno/:path*",
    destination: "/student/:path*",
    permanent: true,
  },
];
