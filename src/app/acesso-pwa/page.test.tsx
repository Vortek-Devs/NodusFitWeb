import { describe, expect, it, vi } from "vitest";
import type { InviteValidation } from "@/lib/auth/invite-validation";

const validated = vi.fn<(token?: string) => Promise<InviteValidation>>();
vi.mock("@/lib/auth/invite-validation", () => ({
  validateInviteToken: (token?: string) => validated(token),
}));
vi.mock("@/components/pwa/opening/pwa-opening", () => ({
  PwaOpening: () => null,
}));
vi.mock("@/components/auth/access-pwa-client", () => ({
  AccessPwaClient: () => null,
}));

import { AccessPwaClient } from "@/components/auth/access-pwa-client";
import AccessPwaPage, { metadata } from "./page";

describe("/acesso-pwa page", () => {
  it("is noindex and renders the PWA client with every section 3.4 param", async () => {
    validated.mockResolvedValue({ status: "valid" });
    const element = await AccessPwaPage({
      searchParams: Promise.resolve({
        perfil: "aluno",
        token: "Abc_1",
        emailVerificado: "1",
        verificacao: "pendente",
        erro: "conta-indisponivel",
        error: "signup_disabled",
        oauthFluxo: "signup",
      }),
    });

    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(validated).toHaveBeenCalledWith("Abc_1");

    const children = (
      element as {
        props: {
          children: Array<{ type?: unknown; props: Record<string, unknown> }>;
        };
      }
    ).props.children;
    const client = children[1];
    expect(client.type).toBe(AccessPwaClient);
    expect(client.props).toEqual({
      initialRole: "aluno",
      invite: { status: "valid" },
      token: "Abc_1",
      emailVerifiedCallback: true,
      verificationPending: true,
      accountError: "conta-indisponivel",
      oauthError: "signup_disabled",
      oauthFlow: "signup",
    });
  });

  it("keeps the /acesso defaults when no params are given", async () => {
    validated.mockResolvedValue({ status: "missing" });
    const element = await AccessPwaPage({ searchParams: Promise.resolve({}) });
    const children = (
      element as { props: { children: Array<{ props: Record<string, unknown> }> } }
    ).props.children;
    expect(children[1].props).toMatchObject({
      initialRole: "personal",
      token: undefined,
      emailVerifiedCallback: false,
      verificationPending: false,
      accountError: undefined,
      oauthError: undefined,
      oauthFlow: undefined,
    });
  });
});
