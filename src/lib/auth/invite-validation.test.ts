import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateInviteToken } from "./invite-validation";

describe("validateInviteToken", () => {
  beforeEach(() => {
    vi.stubEnv("NODUS_API_URL", "https://api.test/base");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses an origin-relative invite URL, ignoring the configured path prefix", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ personal: { name: "Personal Teste" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(validateInviteToken("token-123")).resolves.toMatchObject({
      status: "valid",
      personal: { name: "Personal Teste", initials: "PT" },
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL("https://api.test/api/v1/invites/token-123"),
      { cache: "no-store" },
    );
  });

  it("encodes reserved characters in the invite token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);

    await expect(validateInviteToken("a/b")).resolves.toEqual({ status: "invalid" });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.test/api/v1/invites/a%2Fb",
    );
  });

  it.each([
    "",
    "ftp://api.test",
    "https://user:secret@api.test",
  ])("fails closed for unsafe configuration %s", async (base) => {
    vi.stubEnv("NODUS_API_URL", base);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(validateInviteToken("token-123")).resolves.toEqual({
      status: "invalid",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
