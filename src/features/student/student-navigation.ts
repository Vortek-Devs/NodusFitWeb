/**
 * Logout do Aluno: usa o signOut existente do Better Auth e volta para a rota de
 * acesso com navegação de documento (o compat standalone do PWA decide o destino).
 */
export function navigateToAccess(): void {
  window.location.assign("/acesso");
}
