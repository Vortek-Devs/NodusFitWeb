import { betterAuth } from "better-auth";
import { type MemoryDB, memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deliverPasswordResetEmail,
  PASSWORD_RESET_EMAIL_FAILED_LOG,
  PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG,
} from "./password-reset-delivery";

function createPasswordResetFlow() {
  const memory: MemoryDB = {
    users: [],
    sessions: [],
    accounts: [],
    verifications: [],
  };
  const logs: string[] = [];
  const auth = betterAuth({
    appName: "NodusFitTest",
    baseURL: "https://auth.example.com",
    secret: "test-secret-with-enough-entropy-0123456789abcdef",
    database: memoryAdapter(memory),
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        await deliverPasswordResetEmail({
          token,
          user: user as {
            email: string;
            isActive?: unknown;
            isBanned?: unknown;
            role?: unknown;
          },
          logFailure: (message) => logs.push(message),
        });
      },
    },
    account: {
      modelName: "accounts",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        idToken: "id_token",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    user: {
      modelName: "users",
      fields: {
        emailVerified: "email_verified",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "PERSONAL",
          input: false,
          fieldName: "role",
        },
        isActive: {
          type: "boolean",
          required: true,
          defaultValue: true,
          input: false,
          fieldName: "is_active",
        },
        isBanned: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
          fieldName: "is_banned",
        },
      },
    },
    session: {
      modelName: "sessions",
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "verifications",
      fields: {
        expiresAt: "expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
  });
  return { auth, logs };
}

const fetchMock = vi.fn();
const GENERIC_RESPONSE = {
  status: true,
  message: "If this email exists in our system, check your email for the reset link",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("AUTH_EMAIL_FROM", "Nodus Fit <acesso@example.com>");
  vi.stubEnv("BETTER_AUTH_URL", "https://auth.example.com");
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("request password reset flow with Better Auth 1.6.22", () => {
  it("returns the same generic response and only emails eligible accounts", async () => {
    const { auth, logs } = createPasswordResetFlow();
    const ctx = await auth.$context;
    for (const seed of [
      { email: "normal@example.com", isActive: true, isBanned: false },
      { email: "inativa@example.com", isActive: false, isBanned: false },
      { email: "banida@example.com", isActive: true, isBanned: true },
    ]) {
      await ctx.internalAdapter.createUser({
        email: seed.email,
        name: "Conta Teste",
        emailVerified: true,
        role: "PERSONAL",
        isActive: seed.isActive,
        isBanned: seed.isBanned,
      });
    }

    const request = (email: string) => auth.api.requestPasswordReset({ body: { email } });

    const normal = await request("normal@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(normal).toEqual(GENERIC_RESPONSE);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).to).toEqual([
      "normal@example.com",
    ]);

    fetchMock.mockClear();
    const inactive = await request("inativa@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(inactive).toEqual(GENERIC_RESPONSE);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).to).toEqual([
      "inativa@example.com",
    ]);

    fetchMock.mockClear();
    const banned = await request("banida@example.com");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(banned).toEqual(GENERIC_RESPONSE);

    fetchMock.mockClear();
    const missing = await request("inexistente@example.com");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(missing).toEqual(GENERIC_RESPONSE);
    expect(logs).toEqual([]);
  });

  it("keeps the generic response and logs only a fixed code when delivery fails", async () => {
    const { auth, logs } = createPasswordResetFlow();
    const ctx = await auth.$context;
    await ctx.internalAdapter.createUser({
      email: "normal@example.com",
      name: "Conta Teste",
      emailVerified: true,
      role: "PERSONAL",
      isActive: true,
      isBanned: false,
    });
    fetchMock.mockRejectedValue(
      new Error("provider-private normal@example.com token=segredo"),
    );

    await expect(
      auth.api.requestPasswordReset({ body: { email: "normal@example.com" } }),
    ).resolves.toEqual(GENERIC_RESPONSE);
    expect(logs).toEqual([PASSWORD_RESET_EMAIL_FAILED_LOG]);
    const logged = JSON.stringify(logs);
    expect(logged).not.toContain("normal@example.com");
    expect(logged).not.toContain("segredo");
    expect(logged).not.toContain("provider-private");
  });

  it("keeps the generic response and logs the fixed not-configured code when email env is missing", async () => {
    const { auth, logs } = createPasswordResetFlow();
    const ctx = await auth.$context;
    await ctx.internalAdapter.createUser({
      email: "normal@example.com",
      name: "Conta Teste",
      emailVerified: true,
      role: "PERSONAL",
      isActive: true,
      isBanned: false,
    });
    vi.stubEnv("RESEND_API_KEY", "");

    await expect(
      auth.api.requestPasswordReset({ body: { email: "normal@example.com" } }),
    ).resolves.toEqual(GENERIC_RESPONSE);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs).toEqual([PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG]);
    const logged = JSON.stringify(logs);
    expect(logged).not.toContain("normal@example.com");
  });
});
