import { describe, expect, it } from "vitest";
import {
  buildOAuthErrorCallback,
  buildStudentGoogleLoginCallback,
  buildStudentLoginCallback,
  buildVerificationCallback,
} from "./verification-callback";

describe("verification callback", () => {
  it("builds personal callback", () =>
    expect(buildVerificationCallback("personal")).toBe(
      "/acesso?perfil=personal&emailVerificado=1",
    ));
  it("retains valid invite", () =>
    expect(buildVerificationCallback("aluno", "Abc_123-xyz")).toBe(
      "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
    ));
  it("uses the ordinary login callback when the invite token is malformed", () =>
    expect(buildStudentLoginCallback("not a valid/token")).toBe(
      "/acesso?perfil=aluno&emailVerificado=1",
    ));
  it("retains a valid invite token for student login", () =>
    expect(buildStudentLoginCallback("Abc_123-xyz")).toBe(
      "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
    ));
  it("retains valid invite for Google login without marking it as email verification", () =>
    expect(buildStudentGoogleLoginCallback("Abc_123-xyz")).toBe(
      "/acesso?perfil=aluno&token=Abc_123-xyz",
    ));
  it.each([
    undefined,
    "",
    "<script>",
    "a/b",
    "a%20b",
    "a b",
    "a".repeat(129),
  ])("rejects invalid token %s", (token) =>
    expect(() => buildVerificationCallback("aluno", token)).toThrow(
      "INVITE_TOKEN_INVALID",
    ));
  it.each(["a", "a".repeat(128)])("accepts boundary lengths", (token) =>
    expect(buildVerificationCallback("aluno", token)).toContain(`token=${token}`));
  it("builds a same-origin error callback with role, invite and flow preserved", () => {
    expect(
      buildOAuthErrorCallback("/acesso?perfil=aluno&token=Abc_123-xyz", "login"),
    ).toBe("/acesso?perfil=aluno&token=Abc_123-xyz&oauthFluxo=login");
    expect(buildOAuthErrorCallback("/acesso?perfil=personal", "signup")).toBe(
      "/acesso?perfil=personal&oauthFluxo=signup",
    );
  });
  it.each([
    "https://evil.example/acesso",
    "//evil.example/acesso",
    "/outra-rota",
    "javascript:alert(1)",
  ])("rejects external or non-access OAuth error callback %s", (callbackURL) => {
    expect(() => buildOAuthErrorCallback(callbackURL, "login")).toThrow(
      "OAUTH_CALLBACK_INVALID",
    );
  });
});
