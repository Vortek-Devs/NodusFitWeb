// Parsing único dos parâmetros de acesso (§3.4 do mapa 30), usado por /acesso e
// /acesso-pwa para que as duas rotas caiam na mesma etapa com a mesma semântica.
export type AccessRole = "personal" | "aluno";
export type AccessAccountError = "conta-indisponivel" | "acesso-negado";
export type AccessOAuthFlow = "login" | "signup";

export interface AccessSearchParams {
  perfil?: string;
  role?: string;
  token?: string;
  convite?: string;
  emailVerificado?: string;
  verificacao?: string;
  erro?: string;
  error?: string;
  oauthFluxo?: string;
}

export interface ParsedAccessParams {
  initialRole: AccessRole;
  token?: string;
  emailVerifiedCallback: boolean;
  verificationPending: boolean;
  accountError?: AccessAccountError;
  oauthError?: string;
  oauthFlow?: AccessOAuthFlow;
}

export function parseAccessParams(params: AccessSearchParams): ParsedAccessParams {
  const token = params.token ?? params.convite;
  const requestedRole = params.perfil ?? params.role;
  const accountError =
    params.erro === "conta-indisponivel" || params.erro === "acesso-negado"
      ? params.erro
      : undefined;
  const oauthFlow =
    params.oauthFluxo === "login" || params.oauthFluxo === "signup"
      ? params.oauthFluxo
      : undefined;

  return {
    initialRole: requestedRole === "aluno" ? "aluno" : "personal",
    token,
    emailVerifiedCallback: params.emailVerificado === "1",
    verificationPending: params.verificacao === "pendente",
    accountError,
    oauthError: typeof params.error === "string" ? params.error : undefined,
    oauthFlow,
  };
}
