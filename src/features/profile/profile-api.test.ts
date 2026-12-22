import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchPersonalProfile,
  isPersonalProfileResponse,
  mapSaveProfileFailure,
  PERSONAL_ME_ENDPOINT,
  PROFILE_SAVE_NETWORK_ERROR,
  savePersonalProfile,
} from "./profile-api";

const profile = {
  id: "11111111-1111-4111-8111-111111111111",
  cpf: "52998224725",
  cref: "123456-G/SP",
  telefone: "+5511999999999",
  especialidade: "Hipertrofia",
};

const payload = {
  cpf: "52998224725",
  cref: "123456-G/SP",
  telefone: "+5511999999999",
  especialidade: "Hipertrofia",
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("profile-api", () => {
  it("validates the PersonalProfileResponse contract", () => {
    expect(isPersonalProfileResponse(profile)).toBe(true);
    expect(isPersonalProfileResponse({ ...profile, especialidade: null })).toBe(true);
    expect(isPersonalProfileResponse({ ...profile, id: "not-a-uuid" })).toBe(false);
    expect(isPersonalProfileResponse({ ...profile, cpf: 123 })).toBe(false);
    expect(isPersonalProfileResponse(null)).toBe(false);
  });

  it("maps 400 field errors case-insensitively and keeps unmapped messages separate", () => {
    expect(
      mapSaveProfileFailure(400, {
        errors: {
          cpf: ["CPF inválido."],
          CREF: ["CREF inválido."],
          Outro: ["Mensagem geral."],
        },
      }),
    ).toEqual({
      ok: false,
      fieldErrors: { cpf: "CPF inválido.", cref: "CREF inválido." },
      message: "Mensagem geral.",
    });
    expect(mapSaveProfileFailure(400, { errors: { Outro: ["Dado inválido."] } })).toEqual(
      {
        ok: false,
        fieldErrors: {},
        message: "Dado inválido.",
      },
    );
    expect(mapSaveProfileFailure(400, {})).toEqual({
      ok: false,
      fieldErrors: {},
      message: "Os dados informados são inválidos. Revise os campos e tente novamente.",
    });
  });

  it("uses the documented fallback for 409 without detail", () => {
    expect(mapSaveProfileFailure(409, {})).toEqual({
      ok: false,
      fieldErrors: {},
      message: "Já existe um perfil com o CPF ou CREF informado.",
    });
  });

  it("returns the exact network error message when the PUT cannot be sent", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    expect(await savePersonalProfile(payload)).toEqual({
      ok: false,
      fieldErrors: {},
      message: PROFILE_SAVE_NETWORK_ERROR,
    });
    expect(PROFILE_SAVE_NETWORK_ERROR).toBe(
      "Não foi possível salvar o perfil. Tente novamente.",
    );
  });

  it("rejects a malformed 200 response instead of inventing saved data", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: profile.id }));
    expect(await savePersonalProfile(payload)).toEqual({
      ok: false,
      fieldErrors: {},
      message: "O serviço retornou uma resposta inesperada. Tente novamente.",
    });
  });

  it("sends the PUT to the BFF contract with credentials and returns the saved profile", async () => {
    fetchMock.mockResolvedValue(Response.json(profile));
    expect(await savePersonalProfile(payload)).toEqual({ ok: true, profile });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/backend/v1/me/personal-profile");
    expect(init?.method).toBe("PUT");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual(payload);
  });

  it("loads /api/me with credentials and rejects non-ok or malformed payloads", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ user: {} }));
    await expect(fetchPersonalProfile()).rejects.toThrow("PROFILE_INVALID_RESPONSE");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(fetchPersonalProfile()).rejects.toMatchObject({
      name: "PersonalProfileLoadError",
      message: "PROFILE_LOAD_FAILED",
      status: 503,
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(fetchPersonalProfile()).rejects.toMatchObject({
      name: "PersonalProfileLoadError",
      message: "PROFILE_UNAUTHORIZED",
      status: 401,
    });

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(fetchPersonalProfile()).rejects.toMatchObject({
      name: "PersonalProfileLoadError",
      message: "PROFILE_LOAD_FAILED",
      status: null,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(PERSONAL_ME_ENDPOINT);
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe("include");
  });
});
