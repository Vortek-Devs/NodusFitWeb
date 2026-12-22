// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_ENDPOINT,
  AVATAR_INVALID_RESPONSE_ERROR,
  AVATAR_NETWORK_ERROR,
  deleteMyAvatar,
  isAvatarDeleteResponse,
  isAvatarUploadResponse,
  mapAvatarFailure,
  uploadMyAvatar,
} from "./avatar-api";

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
    [400, { detail: "Arquivo inválido enviado." }, "Arquivo inválido enviado."],
    [
      400,
      {},
      "Não foi possível processar a solicitação da foto. Revise o arquivo e tente novamente.",
    ],
    [401, {}, "Sua sessão expirou. Entre novamente para alterar a foto."],
    [403, {}, "Você não tem permissão para alterar a foto deste perfil."],
    [
      409,
      { detail: "Outra alteração de foto aconteceu antes." },
      "Outra alteração de foto aconteceu antes.",
    ],
    [
      409,
      {},
      "A foto foi alterada em outra sessão. Recarregue a página e tente novamente.",
    ],
    [413, {}, "A imagem ultrapassa o limite de 2 MB. Escolha uma foto menor."],
    [415, {}, "Formato de imagem não suportado. Envie um arquivo JPG, PNG ou WebP."],
    [422, {}, "Não foi possível processar a imagem. Envie outra foto JPG, PNG ou WebP."],
    [
      500,
      { detail: "stack trace secret" },
      "Não foi possível atualizar a foto agora. Tente novamente em instantes.",
    ],
    [
      503,
      { detail: "detalhe interno" },
      "Não foi possível atualizar a foto agora. Tente novamente em instantes.",
    ],
    [418, {}, "Não foi possível atualizar a foto. Tente novamente."],
  ])("maps ProblemDetails %s to a clear pt-BR message (%j)", async (status, body, message) => {
    const failure = mapAvatarFailure(status, body);
    expect(failure).toEqual({ ok: false, status, message });
    expect(failure.message).not.toContain("stack trace secret");
    expect(failure.message).not.toContain("detalhe interno");
  });

  it("returns the mapped error for non-ok upload and delete responses", async () => {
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
});
