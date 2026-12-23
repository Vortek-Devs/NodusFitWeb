import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));

import {
  confirmNodusPasswordReset,
  PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
  PASSWORD_RESET_INVALID_LINK_MESSAGE,
  PASSWORD_RESET_RATE_LIMIT_MESSAGE,
  PASSWORD_RESET_REQUEST_ERROR_MESSAGE,
  PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
  PASSWORD_RESET_SUCCESS_MESSAGE,
  PASSWORD_RESET_TOO_LONG_MESSAGE,
  PASSWORD_RESET_WEAK_PASSWORD_MESSAGE,
  requestNodusPasswordReset,
} from "./password-recovery-actions";

const token = "Abcdefghijklmnopqrstuvwx";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("request password reset action", () => {
  it("asks Better Auth with only the email (no client redirect target)", async () => {
    client.requestPasswordReset.mockResolvedValue({
      data: { status: true, message: "If this email exists in our system..." },
      error: null,
    });
    await expect(requestNodusPasswordReset("pessoa@exemplo.com")).resolves.toEqual({
      status: "received",
      message: PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
    });
    expect(client.requestPasswordReset).toHaveBeenCalledWith({
      email: "pessoa@exemplo.com",
    });
  });

  it("reports the rate limit separately from generic failures", async () => {
    client.requestPasswordReset.mockResolvedValue({
      data: null,
      error: { status: 429, message: "Too many requests" },
    });
    await expect(requestNodusPasswordReset("pessoa@exemplo.com")).resolves.toEqual({
      status: "rate-limited",
      message: PASSWORD_RESET_RATE_LIMIT_MESSAGE,
    });
  });

  it("never echoes provider or exception details in error messages", async () => {
    const secret = `token=${token} https://auth.example.com/redefinir-senha#${token}`;
    client.requestPasswordReset.mockResolvedValue({
      data: null,
      error: { status: 500, message: secret },
    });
    const failure = await requestNodusPasswordReset("pessoa@exemplo.com");
    expect(failure).toEqual({
      status: "error",
      message: PASSWORD_RESET_REQUEST_ERROR_MESSAGE,
    });
    expect(JSON.stringify(failure)).not.toContain(token);

    client.requestPasswordReset.mockRejectedValue(new Error(secret));
    const thrown = await requestNodusPasswordReset("pessoa@exemplo.com");
    expect(thrown).toEqual({
      status: "error",
      message: PASSWORD_RESET_REQUEST_ERROR_MESSAGE,
    });
    expect(JSON.stringify(thrown)).not.toContain(token);
  });
});

describe("confirm password reset action", () => {
  it("sends token and new password to Better Auth", async () => {
    client.resetPassword.mockResolvedValue({ data: { status: true }, error: null });
    await expect(
      confirmNodusPasswordReset({ token, newPassword: "SenhaForte123" }),
    ).resolves.toEqual({
      status: "reset",
      message: PASSWORD_RESET_SUCCESS_MESSAGE,
    });
    expect(client.resetPassword).toHaveBeenCalledWith({
      token,
      newPassword: "SenhaForte123",
    });
  });

  it.each([
    ["INVALID_TOKEN", "invalid-link", PASSWORD_RESET_INVALID_LINK_MESSAGE],
    ["PASSWORD_TOO_SHORT", "weak-password", PASSWORD_RESET_WEAK_PASSWORD_MESSAGE],
    ["PASSWORD_TOO_LONG", "weak-password", PASSWORD_RESET_TOO_LONG_MESSAGE],
  ])("maps %s to the matching state", async (code, status, message) => {
    client.resetPassword.mockResolvedValue({
      data: null,
      error: { code, message: `provider detail ${token}` },
    });
    const result = await confirmNodusPasswordReset({
      token,
      newPassword: "SenhaForte123",
    });
    expect(result).toEqual({ status, message });
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it("never echoes raw errors or an unexpected empty response", async () => {
    const secret = `https://auth.example.com/redefinir-senha#token=${token}`;
    client.resetPassword.mockResolvedValue({
      data: null,
      error: { code: "UNKNOWN", message: secret },
    });
    const failure = await confirmNodusPasswordReset({
      token,
      newPassword: "SenhaForte123",
    });
    expect(failure).toEqual({
      status: "error",
      message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
    });
    expect(JSON.stringify(failure)).not.toContain(token);

    client.resetPassword.mockResolvedValue({ data: null, error: null });
    await expect(
      confirmNodusPasswordReset({ token, newPassword: "SenhaForte123" }),
    ).resolves.toEqual({
      status: "error",
      message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
    });

    client.resetPassword.mockRejectedValue(new Error(secret));
    const thrown = await confirmNodusPasswordReset({
      token,
      newPassword: "SenhaForte123",
    });
    expect(thrown).toEqual({
      status: "error",
      message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
    });
    expect(JSON.stringify(thrown)).not.toContain(token);
  });
});
