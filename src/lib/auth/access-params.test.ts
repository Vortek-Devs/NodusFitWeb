import { describe, expect, it } from "vitest";
import { parseAccessParams } from "./access-params";

describe("parseAccessParams", () => {
  it("uses the same defaults as /acesso", () => {
    expect(parseAccessParams({})).toEqual({
      initialRole: "personal",
      token: undefined,
      emailVerifiedCallback: false,
      verificationPending: false,
      accountError: undefined,
      oauthError: undefined,
      oauthFlow: undefined,
    });
  });

  it("maps every parameter of section 3.4", () => {
    expect(
      parseAccessParams({
        perfil: "aluno",
        role: "personal",
        token: "Abc_1",
        convite: "Ignored_2",
        emailVerificado: "1",
        verificacao: "pendente",
        erro: "conta-indisponivel",
        error: "signup_disabled",
        oauthFluxo: "signup",
      }),
    ).toEqual({
      initialRole: "aluno",
      token: "Abc_1",
      emailVerifiedCallback: true,
      verificationPending: true,
      accountError: "conta-indisponivel",
      oauthError: "signup_disabled",
      oauthFlow: "signup",
    });
  });

  it("accepts role and convite as aliases", () => {
    const parsed = parseAccessParams({ role: "aluno", convite: "Code_9" });
    expect(parsed.initialRole).toBe("aluno");
    expect(parsed.token).toBe("Code_9");
  });

  it("ignores unknown values of erro, oauthFluxo and emailVerificado", () => {
    const parsed = parseAccessParams({
      erro: "outro",
      oauthFluxo: "other",
      emailVerificado: "0",
      verificacao: "ok",
      perfil: "admin",
    });
    expect(parsed.initialRole).toBe("personal");
    expect(parsed.accountError).toBeUndefined();
    expect(parsed.oauthFlow).toBeUndefined();
    expect(parsed.emailVerifiedCallback).toBe(false);
    expect(parsed.verificationPending).toBe(false);
  });

  it("keeps acesso-negado and login flow", () => {
    const parsed = parseAccessParams({
      erro: "acesso-negado",
      oauthFluxo: "login",
      error: "account_not_linked",
    });
    expect(parsed.accountError).toBe("acesso-negado");
    expect(parsed.oauthFlow).toBe("login");
    expect(parsed.oauthError).toBe("account_not_linked");
  });
});
