import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deliverPasswordResetEmail,
  PASSWORD_RESET_EMAIL_FAILED_LOG,
  PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG,
} from "./password-reset-delivery";

const email = "pessoa@example.com";
const token = "Abcdefghijklmnopqrstuvwx";

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("AUTH_EMAIL_FROM", "Nodus Fit <acesso@example.com>");
  vi.stubEnv("BETTER_AUTH_URL", "https://auth.example.com");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("password reset delivery decision", () => {
  it("skips banned accounts before building or sending any link", async () => {
    const logFailure = vi.fn();
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: true, role: "PERSONAL" },
        logFailure,
      }),
    ).resolves.toBe("skipped-banned");
    expect(fetch).not.toHaveBeenCalled();
    expect(logFailure).not.toHaveBeenCalled();
  });

  it("still sends to inactive accounts because password change does not grant web access", async () => {
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: false, isBanned: false, role: "ALUNO" },
      }),
    ).resolves.toBe("sent");
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.to).toEqual([email]);
    expect(body.subject).toBe("Crie sua nova senha no Sulco FitApp");
    expect(body.text).toContain(
      `https://auth.example.com/redefinir-senha?perfil=aluno#token=${token}`,
    );
  });

  it("sends to an active, unbanned account", async () => {
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
      }),
    ).resolves.toBe("sent");
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.text).toContain(
      `https://auth.example.com/redefinir-senha?perfil=personal#token=${token}`,
    );
  });

  it("logs only the fixed delivery failure code and never sensitive data", async () => {
    const providerSecret = `${email} ${token} https://auth.example.com/redefinir-senha#token=${token} provider-private`;
    vi.mocked(fetch).mockRejectedValue(new Error(providerSecret));
    const logFailure = vi.fn();
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
        logFailure,
      }),
    ).resolves.toBe("failed");

    expect(logFailure).toHaveBeenCalledTimes(1);
    expect(logFailure).toHaveBeenCalledWith(PASSWORD_RESET_EMAIL_FAILED_LOG);
    const logged = JSON.stringify(logFailure.mock.calls);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain(email);
    expect(logged).not.toContain("redefinir-senha");
    expect(logged).not.toContain("provider-private");
  });

  it("logs only the fixed not-configured code when email env is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const logFailure = vi.fn();
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
        logFailure,
      }),
    ).resolves.toBe("failed");

    expect(fetch).not.toHaveBeenCalled();
    expect(logFailure).toHaveBeenCalledTimes(1);
    expect(logFailure).toHaveBeenCalledWith(PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG);
    const logged = JSON.stringify(logFailure.mock.calls);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain(email);
    expect(logged).not.toContain("redefinir-senha");
    expect(logged).not.toContain("test-key");
  });

  it("differentiates not-configured from delivery failure in default console logs", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.stubEnv("AUTH_EMAIL_FROM", "");
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
      }),
    ).resolves.toBe("failed");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenLastCalledWith(
      PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG,
    );

    vi.stubEnv("AUTH_EMAIL_FROM", "Nodus Fit <acesso@example.com>");
    const providerSecret = `${email} token=${token} provider-private`;
    vi.mocked(fetch).mockRejectedValue(new Error(providerSecret));
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
      }),
    ).resolves.toBe("failed");
    expect(consoleError).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenLastCalledWith(PASSWORD_RESET_EMAIL_FAILED_LOG);

    const logged = JSON.stringify(consoleError.mock.calls);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain(email);
    expect(logged).not.toContain("redefinir-senha");
    expect(logged).not.toContain("provider-private");
    expect(PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG).not.toBe(
      PASSWORD_RESET_EMAIL_FAILED_LOG,
    );
  });

  it("does not log when delivery succeeds", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      deliverPasswordResetEmail({
        token,
        user: { email, isActive: true, isBanned: false, role: "PERSONAL" },
      }),
    ).resolves.toBe("sent");
    expect(consoleError).not.toHaveBeenCalled();
  });
});
