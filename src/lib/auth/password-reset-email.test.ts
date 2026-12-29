import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildNodusPasswordResetLink,
  sendNodusPasswordResetEmail,
} from "./password-reset-email";

const email = "person@example.com";
const token = "Abcdefghijklmnopqrstuvwx";
const url = `https://auth.example.com/redefinir-senha?perfil=personal#token=${token}`;

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("AUTH_EMAIL_FROM", "Nodus Fit <acesso@example.com>");
  vi.stubEnv("BETTER_AUTH_URL", "https://auth.example.com");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("password reset email delivery", () => {
  it("sends the reset link through Resend with Portuguese copy", async () => {
    await sendNodusPasswordResetEmail({ email, url });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [endpoint, request] = vi.mocked(fetch).mock.calls[0];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(request?.method).toBe("POST");
    expect(request?.headers).toMatchObject({
      authorization: "Bearer test-key",
      "content-type": "application/json",
      "idempotency-key": `nodus-password-reset-${createHash("sha256").update(url, "utf8").digest("hex")}`,
    });
    const body = JSON.parse(String(request?.body));
    expect(body).toMatchObject({
      from: "Nodus Fit <acesso@example.com>",
      to: [email],
      subject: "Crie sua nova senha no Sulco FitApp",
    });
    expect(body.text).toContain(url);
    expect(body.text).toContain("1 hora");
    expect(body.text).toContain("Vamos criar sua nova senha");
    expect(body.text).toContain(
      "Não foi você? Pode ignorar este e-mail. Sua senha continua a mesma.",
    );
    expect(body.html).toContain('lang="pt-BR"');
    expect(body.html).toContain("<title>Crie sua nova senha no Sulco FitApp</title>");
    expect(body.html).toContain("Vamos criar sua nova senha</h1>");
    expect(body.html).toContain("Criar nova senha</a>");
    expect(body.html).toContain("O link vale por 1 hora e só funciona uma vez.");
    expect(body.html).toContain("Pode ignorar este e-mail. Sua senha continua a mesma.");
    expect(body.html).toContain(url.replaceAll("&", "&amp;"));
    expect(body.html).not.toMatch(/<script|person@example.com/i);
    expect(body.html.match(/<h1\b/gi) ?? []).toHaveLength(1);
    const images = body.html.match(/<img\b[^>]*>/gi) ?? [];
    expect(images).toHaveLength(1);
    expect(images[0]).toContain('alt="Sulco FitApp"');
    const imageSrc = images[0].match(/\bsrc="([^"]*)"/i)?.[1];
    expect(imageSrc).toBe("https://auth.example.com/brand/sulco-email-topo.png");
    expect(imageSrc).not.toContain(token);
    expect(imageSrc).not.toContain(email);
    expect(new Set(body.html.match(/#[\da-f]{6}/gi))).toEqual(
      new Set([
        "#000000",
        "#2f2f33",
        "#101013",
        "#ff7416",
        "#ffffff",
        "#d6d4d6",
        "#ffa45f",
        "#120c09",
        "#a1a1a6",
        "#1f1f22",
      ]),
    );
  });

  it("uses a distinct idempotency key per trusted link", async () => {
    const { buildNodusPasswordResetLink: build } = await import("./password-reset-email");
    const otherRole = build({ token, role: "ALUNO" });
    for (const link of [url, url, otherRole])
      await sendNodusPasswordResetEmail({ email, url: link });
    const keys = vi
      .mocked(fetch)
      .mock.calls.map(([, request]) =>
        new Headers(request?.headers).get("idempotency-key"),
      );
    expect(keys[0]).toMatch(/^nodus-password-reset-[a-f0-9]{64}$/);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).not.toBe(keys[2]);
  });

  it.each([
    "RESEND_API_KEY",
    "AUTH_EMAIL_FROM",
    "BETTER_AUTH_URL",
  ])("requires %s only when invoked", async (key) => {
    vi.stubEnv(key, "");
    const delivery = sendNodusPasswordResetEmail({ email, url });
    await expect(delivery).rejects.toMatchObject({
      name: "PasswordResetEmailError",
      message: "EMAIL_DELIVERY_NOT_CONFIGURED",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
    });
    await expect(delivery).rejects.not.toHaveProperty("cause");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["https://evil.example.com/redefinir-senha#token=x", "https://auth.example.com"],
    ["http://auth.example.com/redefinir-senha#token=x", "https://auth.example.com"],
    ["https://auth.example.com:444/redefinir-senha#token=x", "https://auth.example.com"],
    [
      "https://user:password@auth.example.com/redefinir-senha#token=x",
      "https://auth.example.com",
    ],
    [url, "javascript:alert(1)"],
    [url, "https://user:password@auth.example.com"],
  ])("rejects unsafe link/base pair %s %s", async (link, base) => {
    vi.stubEnv("BETTER_AUTH_URL", base);
    const delivery = sendNodusPasswordResetEmail({ email, url: link });
    await expect(delivery).rejects.toMatchObject({
      name: "PasswordResetEmailError",
      message: "EMAIL_DELIVERY_FAILED",
      code: "EMAIL_DELIVERY_FAILED",
    });
    await expect(delivery).rejects.not.toHaveProperty("cause");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never leaks token, link or provider details in delivery errors", async () => {
    const secret = `${email} ${url} test-key provider-private-detail`;
    vi.mocked(fetch).mockResolvedValue(new Response(secret, { status: 429 }));
    const delivery = sendNodusPasswordResetEmail({ email, url });
    await expect(delivery).rejects.toMatchObject({
      name: "PasswordResetEmailError",
      message: "EMAIL_DELIVERY_FAILED",
      code: "EMAIL_DELIVERY_FAILED",
    });
    const error = await delivery.catch((reason: unknown) => reason);
    expect(String(error)).not.toContain(token);
    expect(JSON.stringify(error)).not.toContain(token);
    expect(JSON.stringify(error)).not.toContain(url);
    expect(error).not.toHaveProperty("cause");
    expect(JSON.stringify(error)).not.toContain(secret);
  });

  it("aborts the Resend request after 10 seconds without logging email or token", async () => {
    const timeoutSignal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeoutSignal);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await sendNodusPasswordResetEmail({ email, url });
      expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
      expect(vi.mocked(fetch).mock.calls[0][1]?.signal).toBe(timeoutSignal);
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("maps a Resend timeout to EMAIL_DELIVERY_FAILED without logging email or token", async () => {
    vi.mocked(fetch).mockRejectedValue(
      Object.assign(new Error("The operation was aborted due to timeout"), {
        name: "TimeoutError",
      }),
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const delivery = sendNodusPasswordResetEmail({ email, url });
      await expect(delivery).rejects.toMatchObject({
        name: "PasswordResetEmailError",
        message: "EMAIL_DELIVERY_FAILED",
        code: "EMAIL_DELIVERY_FAILED",
      });
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("normalizes network failures without provider or exception details", async () => {
    const secret = `${email} ${url} test-key`;
    vi.mocked(fetch).mockRejectedValue(new Error(secret));
    const delivery = sendNodusPasswordResetEmail({ email, url });
    await expect(delivery).rejects.toMatchObject({
      name: "PasswordResetEmailError",
      message: "EMAIL_DELIVERY_FAILED",
    });
    const error = await delivery.catch((reason: unknown) => reason);
    expect(JSON.stringify(error)).not.toContain(token);
    expect(error).not.toHaveProperty("cause");
  });

  it("links the reset URL built from BETTER_AUTH_URL to the trusted origin", async () => {
    const link = buildNodusPasswordResetLink({ token, role: "ALUNO" });
    await sendNodusPasswordResetEmail({ email, url: link });
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.text).toContain(link);
    expect(new URL(link).origin).toBe("https://auth.example.com");
  });
});
