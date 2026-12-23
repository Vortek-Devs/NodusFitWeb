import { afterEach, describe, expect, it, vi } from "vitest";
import {
  accessPathForRole,
  normalizeRecoveryRole,
  parsePasswordResetToken,
  passwordResetRequestPathForRole,
} from "./password-recovery";
import { buildNodusPasswordResetLink } from "./password-reset-email";

const token = "Abcdefghijklmnopqrstuvwx";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("password recovery navigation rules", () => {
  it("normalizes only the aluno profile to its role", () => {
    expect(normalizeRecoveryRole("aluno")).toBe("aluno");
    expect(normalizeRecoveryRole("personal")).toBe("personal");
    expect(normalizeRecoveryRole(["aluno"])).toBe("personal");
    expect(normalizeRecoveryRole(undefined)).toBe("personal");
    expect(normalizeRecoveryRole("admin")).toBe("personal");
  });

  it("builds only fixed same-origin paths for the role", () => {
    expect(accessPathForRole("personal")).toBe("/acesso?perfil=personal");
    expect(accessPathForRole("aluno")).toBe("/acesso?perfil=aluno");
    expect(passwordResetRequestPathForRole("personal")).toBe(
      "/recuperar-senha?perfil=personal",
    );
    expect(passwordResetRequestPathForRole("aluno")).toBe(
      "/recuperar-senha?perfil=aluno",
    );
  });

  it("reads the reset token only from the URL fragment", () => {
    expect(parsePasswordResetToken(`#token=${token}`)).toBe(token);
    expect(parsePasswordResetToken(`#perfil=aluno&token=${token}`)).toBe(token);
    expect(parsePasswordResetToken("")).toBeNull();
    expect(parsePasswordResetToken("#token=curto")).toBeNull();
    expect(parsePasswordResetToken(`#token=${token}%3C`)).toBeNull();
    expect(parsePasswordResetToken(`#outro=${token}`)).toBeNull();
  });
});

describe("password reset link", () => {
  it("builds a trusted link with the role and the token in the fragment", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://auth.example.com");
    const link = buildNodusPasswordResetLink({ token, role: "ALUNO" });
    expect(link).toBe(
      `https://auth.example.com/redefinir-senha?perfil=aluno#token=${token}`,
    );
    expect(new URL(link).searchParams.get("token")).toBeNull();
    expect(buildNodusPasswordResetLink({ token, role: "PERSONAL" })).toBe(
      `https://auth.example.com/redefinir-senha?perfil=personal#token=${token}`,
    );
    expect(buildNodusPasswordResetLink({ token })).toBe(
      `https://auth.example.com/redefinir-senha?perfil=personal#token=${token}`,
    );
  });

  it("permits credential-free local HTTP", () => {
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3010");
    expect(buildNodusPasswordResetLink({ token, role: "ALUNO" })).toBe(
      `http://localhost:3010/redefinir-senha?perfil=aluno#token=${token}`,
    );
  });

  it("fails closed without configuration or with an unsafe base URL", () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(() => buildNodusPasswordResetLink({ token })).toThrowError(
      expect.objectContaining({
        name: "PasswordResetEmailError",
        code: "EMAIL_DELIVERY_NOT_CONFIGURED",
        message: "EMAIL_DELIVERY_NOT_CONFIGURED",
      }),
    );

    for (const base of [
      "javascript:alert(1)",
      "ftp://auth.example.com",
      "https://user:password@auth.example.com",
      "invalid",
    ]) {
      vi.stubEnv("BETTER_AUTH_URL", base);
      expect(() => buildNodusPasswordResetLink({ token })).toThrowError(
        expect.objectContaining({
          name: "PasswordResetEmailError",
          code: "EMAIL_DELIVERY_FAILED",
          message: "EMAIL_DELIVERY_FAILED",
        }),
      );
    }
  });

  it("rejects malformed tokens before building a link", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://auth.example.com");
    for (const invalidToken of ["", "curto", `${token}<script>`, `${token}/../x`]) {
      expect(() => buildNodusPasswordResetLink({ token: invalidToken })).toThrowError(
        expect.objectContaining({
          name: "PasswordResetEmailError",
          code: "EMAIL_DELIVERY_FAILED",
        }),
      );
    }
  });
});
