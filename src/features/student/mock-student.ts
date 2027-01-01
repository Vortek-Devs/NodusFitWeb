/**
 * Mock de dados do aluno Jeferson (fixtures realistas para emular as telas do aluno no PWA).
 *
 * Flag hardcoded — depois vira env:
 *   MOCK_STUDENT_ENABLED = process.env.NEXT_PUBLIC_MOCK_STUDENT_ENABLED === "true"
 *   MOCK_STUDENT_EMAIL = process.env.NEXT_PUBLIC_MOCK_STUDENT_EMAIL ?? ""
 *
 * Gate estrito: só liga quando a sessão autenticada tem exatamente este e-mail.
 * Sem sessão/e-mail confiável, ou com qualquer outra conta, o caminho é o real.
 */

export const MOCK_STUDENT_ENABLED = true;
export const MOCK_STUDENT_EMAIL = "jeferson@teste.com";

/**
 * Estado das telas para emular (troque a constante e recarregue o PWA):
 * - "default": treino de hoje + treino em andamento (séries feitas/atual/a fazer, descanso e série guardada);
 * - "fresh-workout": treino de hoje disponível, sem treino em andamento salvo;
 * - "empty": nenhuma atribuição (estado vazio);
 * - "rest-day": plano ativo sem sessão para hoje (REST_DAY);
 * - "upcoming": plano agendado para começar em breve (UPCOMING_ASSIGNMENT);
 * - "loading": requisições do mock ficam pendentes (estado de carregando);
 * - "error": falha de API simulada;
 * - "offline": falha de rede simulada (sem conexão).
 */
export type MockStudentState =
  | "default"
  | "fresh-workout"
  | "empty"
  | "rest-day"
  | "upcoming"
  | "loading"
  | "error"
  | "offline";

export const MOCK_STUDENT_STATE: MockStudentState = "default";

export const MOCK_STUDENT_PROFILE = {
  name: "Jeferson Souza",
  email: "jeferson@teste.com",
  initials: "JS",
  birthDate: "1993-04-18",
  goal: "Hipertrofia e condicionamento",
  heightCm: 178,
  weightKg: 78.4,
  planLabel: "Aluno teste · dados fictícios",
} as const;

export type MockStudentProfile = typeof MOCK_STUDENT_PROFILE;

/** Gate estrito por conta autenticada (e-mail exatamente igual, sem fallback). */
export function isMockStudentSession(email: string | null | undefined): boolean {
  if (!MOCK_STUDENT_ENABLED) return false;
  if (typeof email !== "string") return false;
  return email.trim().toLowerCase() === MOCK_STUDENT_EMAIL;
}

/** Perfil de exibição do mock (nome/e-mail fictícios) só para a conta autorizada. */
export function mockStudentProfileFor(
  email: string | null | undefined,
): MockStudentProfile | null {
  return isMockStudentSession(email) ? MOCK_STUDENT_PROFILE : null;
}

/** Identidade de exibição (casca do aluno): fixture só na conta autorizada. */
export function studentDisplayIdentity(
  email: string | null | undefined,
  fallback: { name: string; email: string },
): { name: string; email: string } {
  const profile = mockStudentProfileFor(email);
  return profile ? { name: profile.name, email: profile.email } : fallback;
}
