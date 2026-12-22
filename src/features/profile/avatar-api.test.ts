// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_ENDPOINT,
  AVATAR_INVALID_RESPONSE_ERROR,
  AVATAR_NETWORK_ERROR,
  AVATAR_REQUEST_TIMEOUT_MS,
  deleteMyAvatar,
  isAvatarDeleteResponse,
  isAvatarUploadResponse,
  mapAvatarFailure,
  uploadMyAvatar,
} from "./avatar-api";

const OriginalAbortSignal = AbortSignal;
const updatedAt = "2026-12-22T01:00:00Z";
const imageUrl = "https://cdn.example.test/avatar.webp";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function formFile(): File {
  return new File([new Uint8Array(16)], "avatar.webp", { type: "image/webp" });
}

function problem(status: number, body: Record<string, unknown> = {}) {
  return Response.json(
    { type: "about:blank", title: "Falha", status, ...body },
    { status },
  );
}

describe("avatar-api", () => {
  it("uploads the optimized file as multipart field 'file' without manual Content-Type", async () => {
    const file = formFile();
    fetchMock.mockResolvedValue(
      Response.json({ image: imageUrl, avatarSource: "CUSTOM", updatedAt }),
    );

    const result = await uploadMyAvatar(file);

    expect(result).toEqual({
      ok: true,
      data: { image: imageUrl, avatarSource: "CUSTOM", updatedAt },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(AVATAR_ENDPOINT);
    expect(url).toBe("/api/backend/v1/me/avatar");
    expect(init?.method).toBe("PUT");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init?.body as FormData;
    expect([...body.keys()]).toEqual(["file"]);
    const sent = body.get("file");
    expect(sent).toBeInstanceOf(File);
    expect((sent as File).name).toBe("avatar.webp");
    expect((sent as File).type).toBe("image/webp");
    expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/content-type/i);
  });

  it("deletes the avatar with DELETE and credentials", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ image: null, avatarSource: "NONE", updatedAt }),
    );

    const result = await deleteMyAvatar();

    expect(result).toEqual({
      ok: true,
      data: { image: null, avatarSource: "NONE", updatedAt },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(AVATAR_ENDPOINT);
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeUndefined();
  });

  it("attaches a 30s timeout signal to upload and delete requests", async () => {
    const signals = [new AbortController().signal, new AbortController().signal];
    let index = 0;
    const timeout = vi.fn((_ms: number) => signals[index++]);
    class MockAbortSignal extends OriginalAbortSignal {}
    Object.defineProperty(MockAbortSignal, "timeout", {
      configurable: true,
      value: timeout,
    });
    vi.stubGlobal("AbortSignal", MockAbortSignal);
    fetchMock.mockResolvedValueOnce(
      Response.json({ image: imageUrl, avatarSource: "CUSTOM", updatedAt }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json({ image: null, avatarSource: "NONE", updatedAt }),
    );

    await uploadMyAvatar(formFile());
    await deleteMyAvatar();

    expect(AVATAR_REQUEST_TIMEOUT_MS).toBe(30_000);
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([30_000, 30_000]);
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(signals[0]);
    expect(fetchMock.mock.calls[1][1]?.signal).toBe(signals[1]);
  });

  it("falls back safely when AbortSignal.timeout is unavailable", async () => {
    class NoTimeoutAbortSignal extends OriginalAbortSignal {}
    Object.defineProperty(NoTimeoutAbortSignal, "timeout", {
      configurable: true,
      value: undefined,
    });
    vi.stubGlobal("AbortSignal", NoTimeoutAbortSignal);
    fetchMock.mockResolvedValueOnce(
      Response.json({ image: imageUrl, avatarSource: "CUSTOM", updatedAt }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json({ image: null, avatarSource: "NONE", updatedAt }),
    );

    await expect(uploadMyAvatar(formFile())).resolves.toMatchObject({ ok: true });
    await expect(deleteMyAvatar()).resolves.toMatchObject({ ok: true });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeUndefined();
    expect(fetchMock.mock.calls[1][1]?.signal).toBeUndefined();
  });

  it("validates the strict 200 response contracts", () => {
    expect(
      isAvatarUploadResponse({ image: imageUrl, avatarSource: "CUSTOM", updatedAt }),
    ).toBe(true);
    expect(isAvatarDeleteResponse({ image: null, avatarSource: "NONE", updatedAt })).toBe(
      true,
    );
    expect(
      isAvatarUploadResponse({ image: imageUrl, avatarSource: "GOOGLE", updatedAt }),
    ).toBe(false);
    expect(
      isAvatarDeleteResponse({ image: imageUrl, avatarSource: "NONE", updatedAt }),
    ).toBe(false);
  });

  it.each([
    [
      "upload com imagem http",
      { image: "http://cdn.example.test/a.webp", avatarSource: "CUSTOM", updatedAt },
    ],
    [
      "upload com avatarSource errado",
      { image: imageUrl, avatarSource: "GOOGLE", updatedAt },
    ],
    [
      "upload com updatedAt inválido",
      { image: imageUrl, avatarSource: "CUSTOM", updatedAt: "2026-12-22" },
    ],
    ["upload com image null", { image: null, avatarSource: "CUSTOM", updatedAt }],
  ])("rejects malformed upload 200 (%s) without inventing data", async (_label, body) => {
    fetchMock.mockResolvedValue(Response.json(body));
    expect(await uploadMyAvatar(formFile())).toEqual({
      ok: false,
      status: 200,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    });
  });

  it.each([
    ["delete com image não nula", { image: imageUrl, avatarSource: "NONE", updatedAt }],
    [
      "delete com avatarSource errado",
      { image: null, avatarSource: "CUSTOM", updatedAt },
    ],
    [
      "delete sem updatedAt válido",
      { image: null, avatarSource: "NONE", updatedAt: "ontem" },
    ],
  ])("rejects malformed delete 200 (%s) without inventing data", async (_label, body) => {
    fetchMock.mockResolvedValue(Response.json(body));
    expect(await deleteMyAvatar()).toEqual({
      ok: false,
      status: 200,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    });
  });

  it("rejects non-JSON 200 bodies", async () => {
    fetchMock.mockResolvedValueOnce(new Response("ok", { status: 200 }));
    expect(await uploadMyAvatar(formFile())).toMatchObject({
      ok: false,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    });
    fetchMock.mockResolvedValueOnce(new Response("", { status: 200 }));
    expect(await deleteMyAvatar()).toMatchObject({
      ok: false,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    });
  });

  it.each([
    [400, "Não foi possível enviar a foto. Verifique o arquivo e tente novamente."],
    [401, "Sua sessão expirou. Entre novamente para alterar a foto."],
    [403, "Você não tem permissão para alterar a foto deste perfil."],
    [409, "Conclua seu perfil antes de alterar a foto."],
    [413, "A imagem ultrapassa o limite de 2 MB. Escolha uma foto menor."],
    [415, "Formato de imagem não suportado. Envie um arquivo JPG, PNG ou WebP."],
    [422, "Não foi possível processar a imagem. Envie outra foto JPG, PNG ou WebP."],
    [500, "Não foi possível atualizar a foto agora. Tente novamente em instantes."],
    [503, "Não foi possível atualizar a foto agora. Tente novamente em instantes."],
    [418, "Não foi possível atualizar a foto. Tente novamente."],
  ] as [
    number,
    string,
  ][])("maps problem status %s to a fixed pt-BR message", (status, message) => {
    expect(mapAvatarFailure(status)).toEqual({ ok: false, status, message });
  });

  it("never echoes backend detail or PII in non-ok upload and delete responses", async () => {
    fetchMock.mockResolvedValueOnce(
      problem(400, { detail: "PII do usuário: 123.456.789-00" }),
    );
    const upload = await uploadMyAvatar(formFile());
    expect(upload).toEqual({
      ok: false,
      status: 400,
      message: "Não foi possível enviar a foto. Verifique o arquivo e tente novamente.",
    });
    if (!upload.ok) expect(upload.message).not.toMatch(/PII|123\.456/);

    fetchMock.mockResolvedValueOnce(
      problem(409, { detail: "stack trace secret de outra sessão" }),
    );
    const removal = await deleteMyAvatar();
    expect(removal).toEqual({
      ok: false,
      status: 409,
      message: "Conclua seu perfil antes de alterar a foto.",
    });
    if (!removal.ok) expect(removal.message).not.toMatch(/stack trace|secret/i);
  });

  it("returns the fixed mapped error for non-ok upload and delete responses", async () => {
    fetchMock.mockResolvedValueOnce(problem(413, {}));
    expect(await uploadMyAvatar(formFile())).toEqual({
      ok: false,
      status: 413,
      message: "A imagem ultrapassa o limite de 2 MB. Escolha uma foto menor.",
    });
    fetchMock.mockResolvedValueOnce(problem(415, {}));
    expect(await deleteMyAvatar()).toEqual({
      ok: false,
      status: 415,
      message: "Formato de imagem não suportado. Envie um arquivo JPG, PNG ou WebP.",
    });
  });

  it("maps network failures for upload and delete to a clear message", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await uploadMyAvatar(formFile())).toEqual({
      ok: false,
      status: null,
      message: AVATAR_NETWORK_ERROR,
    });
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await deleteMyAvatar()).toEqual({
      ok: false,
      status: null,
      message: AVATAR_NETWORK_ERROR,
    });
    expect(AVATAR_NETWORK_ERROR).toBe(
      "Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.",
    );
  });

  it.each([
    "TimeoutError",
    "AbortError",
  ])("maps a %s rejection (30s timeout/abort) to the network message", async (name) => {
    const error = new Error("timeout secret");
    error.name = name;
    fetchMock.mockRejectedValueOnce(error);
    expect(await uploadMyAvatar(formFile())).toEqual({
      ok: false,
      status: null,
      message: AVATAR_NETWORK_ERROR,
    });
    fetchMock.mockRejectedValueOnce(error);
    expect(await deleteMyAvatar()).toEqual({
      ok: false,
      status: null,
      message: AVATAR_NETWORK_ERROR,
    });
  });
});
