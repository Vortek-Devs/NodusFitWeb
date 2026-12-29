// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PersonalProfileEditClient } from "./personal-profile-edit-client";

const { refresh, replace, optimizeAvatarImageMock } = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  optimizeAvatarImageMock: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("@/lib/images/avatar-image-optimizer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/images/avatar-image-optimizer")>();
  return { ...actual, optimizeAvatarImage: optimizeAvatarImageMock };
});

const userId = "user-1";
const profileId = "11111111-1111-4111-8111-111111111111";
const otherProfileId = "22222222-2222-4222-8222-222222222222";
const endpoint = "/api/backend/v1/me/personal-profile";
const meEndpoint = "/api/backend/me";
const avatarEndpoint = "/api/backend/v1/me/avatar";
const avatarUpdatedAt = "2026-12-22T01:00:00Z";

const profile = {
  id: profileId,
  cpf: "52998224725",
  cref: "123456-G/SP",
  telefone: "+5511999999999",
  especialidade: "Hipertrofia" as string | null,
};

type MeOverrides = {
  user?: Record<string, unknown>;
  personalProfile?: Record<string, unknown> | null;
  onboarding?: { required: boolean; missingFields: string[] };
};

function meResponse(overrides: MeOverrides = {}) {
  return {
    user: {
      userId,
      email: "personal@example.test",
      name: "Personal Nodus",
      role: "PERSONAL",
      emailVerified: true,
      isActive: true,
      isBanned: false,
      personalProfileId: profileId,
      studentProfileId: null,
      ...overrides.user,
    },
    personalProfile:
      overrides.personalProfile === null
        ? null
        : { ...profile, ...overrides.personalProfile },
    studentProfile: null,
    onboarding: overrides.onboarding ?? { required: false, missingFields: [] },
  };
}

function savedProfile(overrides: Record<string, unknown> = {}) {
  return Response.json({ ...profile, ...overrides });
}

function problem(status: number, body: Record<string, unknown>) {
  return Response.json(
    { type: "about:blank", title: "Falha", status, ...body },
    { status },
  );
}

const fetchMock = vi.fn<typeof fetch>();

function mockProfileApi(save: () => Promise<Response> | Response) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === meEndpoint && (!init?.method || init.method === "GET")) {
      return Response.json(meResponse());
    }
    if (url === endpoint && init?.method === "PUT") return save();
    throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${url}`);
  });
}

function putCalls() {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url) === endpoint && init?.method === "PUT",
  );
}

function renderEditor(
  props: { expectedUserId: string; expectedProfileId: string } = {
    expectedUserId: userId,
    expectedProfileId: profileId,
  },
) {
  return render(<PersonalProfileEditClient {...props} />);
}

async function waitForLoaded() {
  const cpf = (await screen.findByLabelText("CPF")) as HTMLInputElement;
  return cpf;
}

function submitForm() {
  fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));
}

function typeInto(input: HTMLInputElement, text: string) {
  const snapshots: { value: string; caret: number }[] = [];
  for (const char of text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const nextValue = `${input.value.slice(0, start)}${char}${input.value.slice(end)}`;
    const nextCaret = start + char.length;
    fireEvent.change(input, {
      target: {
        value: nextValue,
        selectionStart: nextCaret,
        selectionEnd: nextCaret,
      },
    });
    snapshots.push({
      value: input.value,
      caret: input.selectionStart ?? input.value.length,
    });
  }
  return snapshots;
}

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  replace.mockReset();
  optimizeAvatarImageMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PersonalProfileEditClient", () => {
  it("announces loading while the canonical profile is still pending", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    renderEditor();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Carregando dados profissionais…",
    );
  });
  it("loads the existing profile from /api/me with credentials and prefills the masked fields", async () => {
    mockProfileApi(() => savedProfile());
    renderEditor();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Carregando dados profissionais…",
    );
    const cpf = await waitForLoaded();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(meEndpoint);
    expect(init?.credentials).toBe("include");
    expect(init?.method ?? "GET").toBe("GET");

    expect(cpf).toHaveValue("529.982.247-25");
    expect(cpf).toHaveAttribute("aria-describedby", "cpf-hint");
    expect(screen.getByLabelText("CREF")).toHaveValue("123456-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 99999-9999");
    expect(screen.getByLabelText("Especialidade")).toHaveValue("Hipertrofia");
    expect(
      screen.getByText(
        "Código do Brasil +55. Informe DDD e número, ex.: (11) 99999-9999.",
      ),
    ).toHaveAttribute("id", "telefone-hint");

    const telefone = screen.getByLabelText("Telefone");
    expect(telefone).toHaveAttribute("type", "tel");
    expect(telefone).toHaveAttribute("inputmode", "numeric");
    expect(telefone).toHaveAttribute("autocomplete", "tel-national");
    const addon = screen.getByText("+55");
    expect(addon).toHaveAttribute("aria-hidden", "true");
    expect(addon.tagName).toBe("SPAN");
    expect(addon.parentElement).toContainElement(telefone);
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
  });

  it("offers a retry when loading the profile fails", async () => {
    let attempts = 0;
    fetchMock.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) return new Response(null, { status: 503 });
      return Response.json(meResponse());
    });
    renderEditor();

    expect(
      await screen.findByText("Não foi possível carregar seus dados profissionais."),
    ).toBeVisible();
    expect(screen.queryByLabelText("CPF")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await waitForLoaded()).toHaveValue("529.982.247-25");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["outro usuário", { user: { userId: "other-user" } }],
    ["papel não personal", { user: { role: "ALUNO" } }],
    [
      "outro perfil",
      {
        user: { personalProfileId: otherProfileId },
        personalProfile: { id: otherProfileId },
      },
    ],
    ["perfil divergente do ator", { personalProfile: { id: otherProfileId } }],
  ] as [
    string,
    MeOverrides,
  ][])("refuses to render or save when /api/me does not match the authenticated account (%s)", async (_label, overrides) => {
    fetchMock.mockImplementation(async () => Response.json(meResponse(overrides)));
    renderEditor();

    expect(
      await screen.findByText(
        "Não foi possível confirmar o perfil desta conta. Recarregue a página.",
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar perfil" })).toBeNull();
    expect(putCalls()).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("redirects to the access page once when /api/me returns 401, without form or save", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (String(input) === meEndpoint) return new Response(null, { status: 401 });
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    const view = renderEditor();

    await waitFor(() =>
      expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
        scroll: false,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sessão encerrada. Voltando ao acesso.",
    );
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(putCalls()).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    view.rerender(
      <PersonalProfileEditClient expectedUserId={userId} expectedProfileId={profileId} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not loop the 401 redirect under StrictMode", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 401 }));
    render(
      <StrictMode>
        <PersonalProfileEditClient
          expectedUserId={userId}
          expectedProfileId={profileId}
        />
      </StrictMode>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
      scroll: false,
    });
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(putCalls()).toHaveLength(0);
  });

  it.each([
    ["onboarding.required", { onboarding: { required: true, missingFields: ["cpf"] } }],
    ["personalProfile null", { personalProfile: null }],
    ["user.personalProfileId null", { user: { personalProfileId: null } }],
  ] as [
    string,
    MeOverrides,
  ][])("redirects to /onboarding once when /api/me reports a missing profile (%s), without form or save", async (_label, overrides) => {
    fetchMock.mockImplementation(async () => Response.json(meResponse(overrides)));
    renderEditor();

    await waitFor(() =>
      expect(replace).toHaveBeenCalledExactlyOnceWith("/onboarding", {
        scroll: false,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Complete seu perfil profissional. Redirecionando para o onboarding.",
    );
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(putCalls()).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("keeps a GET /api/me 403 as an inline load error without redirecting", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 403 }));
    renderEditor();

    expect(
      await screen.findByText("Não foi possível carregar seus dados profissionais."),
    ).toBeVisible();
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(putCalls()).toHaveLength(0);
  });

  it("applies onboarding masks while typing and pasting", async () => {
    mockProfileApi(() => savedProfile());
    renderEditor();
    await waitForLoaded();

    const cpf = screen.getByLabelText("CPF");
    fireEvent.change(cpf, { target: { value: "52998224725" } });
    expect(cpf).toHaveValue("529.982.247-25");

    const cref = screen.getByLabelText("CREF") as HTMLInputElement;
    fireEvent.change(cref, { target: { value: "" } });
    const crefSteps = typeInto(cref, "123456-G/SP");
    expect(crefSteps.map((step) => step.value)).toEqual([
      "1",
      "12",
      "123",
      "1234",
      "12345",
      "123456",
      "123456-",
      "123456-G",
      "123456-G/",
      "123456-G/S",
      "123456-G/SP",
    ]);
    for (const step of crefSteps) expect(step.caret).toBe(step.value.length);
    fireEvent.change(cref, { target: { value: "54321-g/sp" } });
    expect(cref).toHaveValue("54321-G/SP");

    const telefone = screen.getByLabelText("Telefone") as HTMLInputElement;
    fireEvent.change(telefone, { target: { value: "" } });
    const phoneSteps = typeInto(telefone, "11999999999");
    expect(phoneSteps.map((step) => step.value)).toEqual([
      "(1",
      "(11)",
      "(11) 9",
      "(11) 99",
      "(11) 999",
      "(11) 9999",
      "(11) 9999-9",
      "(11) 9999-99",
      "(11) 9999-999",
      "(11) 9999-9999",
      "(11) 99999-9999",
    ]);
    expect(phoneSteps.some((step) => step.value.includes("+"))).toBe(false);
    fireEvent.change(telefone, { target: { value: "+55 (11) 98888-7777" } });
    expect(telefone).toHaveValue("(11) 98888-7777");
    expect(putCalls()).toHaveLength(0);
  });

  it("blocks invalid CPF, CREF and phone on submit without calling PUT and focuses the summary", async () => {
    mockProfileApi(() => savedProfile());
    renderEditor();
    await waitForLoaded();

    const cpf = screen.getByLabelText("CPF");
    const cref = screen.getByLabelText("CREF");
    const telefone = screen.getByLabelText("Telefone");
    fireEvent.change(cpf, { target: { value: "529.982.247-24" } });
    fireEvent.change(cref, { target: { value: "AB" } });
    fireEvent.change(telefone, { target: { value: "119999" } });
    submitForm();

    expect(putCalls()).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
    const summary = screen.getByRole("alert");
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent("Revise os campos para continuar:");
    expect(summary).toHaveTextContent("CPF: CPF inválido. Confira os números.");
    expect(summary).toHaveTextContent("CREF: CREF deve ter entre 3 e 20 caracteres.");
    expect(summary).toHaveTextContent(
      "Telefone: Telefone deve ter DDD e 8 ou 9 dígitos.",
    );
    expect(cpf).toHaveAttribute("aria-invalid", "true");
    expect(cpf).toHaveAttribute("aria-describedby", "cpf-hint cpf-error");
    expect(cpf).toHaveAttribute("aria-errormessage", "cpf-error");
    expect(screen.getByText("CPF inválido. Confira os números.")).toHaveAttribute(
      "id",
      "cpf-error",
    );
    expect(cref).toHaveAttribute("aria-invalid", "true");
    expect(telefone).toHaveAttribute("aria-invalid", "true");
    expect(cpf).toHaveValue("529.982.247-24");
    expect(cref).toHaveValue("AB");
    expect(telefone).toHaveValue("(11) 9999");

    const summaryLink = within(summary).getByRole("link", { name: /CPF/ });
    expect(summaryLink).toHaveClass("focus-visible:outline-2");
    fireEvent.click(summaryLink);
    expect(cpf).toHaveFocus();

    fireEvent.change(cpf, { target: { value: "11111111111" } });
    expect(cpf).toHaveValue("111.111.111-11");
    submitForm();
    expect(putCalls()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "CPF: CPF inválido. Confira os números.",
    );
  });

  it("saves the normalized payload without account ids and reflects the saved profile", async () => {
    mockProfileApi(() =>
      savedProfile({
        cref: "54321-G/SP",
        telefone: "+5511988887777",
        especialidade: "Performance",
      }),
    );
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: " 54321-g/sp " },
    });
    fireEvent.change(screen.getByLabelText("Telefone"), {
      target: { value: "+55 (11) 98888-7777" },
    });
    fireEvent.change(screen.getByLabelText("Especialidade"), {
      target: { value: "Performance" },
    });
    submitForm();

    await waitFor(() => expect(putCalls()).toHaveLength(1));
    const [url, init] = putCalls()[0];
    expect(url).toBe(endpoint);
    expect(init?.method).toBe("PUT");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({
      cpf: "52998224725",
      cref: "54321-G/SP",
      telefone: "+5511988887777",
      especialidade: "Performance",
    });
    expect(Object.keys(body).sort()).toEqual([
      "cpf",
      "cref",
      "especialidade",
      "telefone",
    ]);
    expect(String(init?.body)).not.toMatch(/userId|profileId|account/i);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Perfil atualizado com sucesso.",
    );
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 98888-7777");
    expect(screen.getByLabelText("Especialidade")).toHaveValue("Performance");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(refresh).toHaveBeenCalledExactlyOnceWith();
    const button = screen.getByRole("button", { name: "Salvar perfil" });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute("aria-busy");
  });

  it("disables every control while pending, ignores concurrent edits and duplicate submits, then applies the saved profile", async () => {
    let resolveSave: (response: Response) => void = () => {};
    mockProfileApi(
      () =>
        new Promise<Response>((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    submitForm();
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    const pendingButton = screen.getByRole("button", { name: "Salvando..." });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");

    const cpf = screen.getByLabelText("CPF");
    const cref = screen.getByLabelText("CREF");
    const telefone = screen.getByLabelText("Telefone");
    const especialidade = screen.getByLabelText("Especialidade");
    for (const control of [cpf, cref, telefone, especialidade]) {
      expect(control).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Atualizar dados" })).toBeDisabled();

    fireEvent.change(cref, { target: { value: "12345-G/SP" } });
    fireEvent.change(telefone, { target: { value: "(11) 98888-7777" } });
    fireEvent.change(especialidade, { target: { value: "Performance" } });
    expect(cref).toHaveValue("54321-G/SP");
    expect(telefone).toHaveValue("(11) 99999-9999");
    expect(especialidade).toHaveValue("Hipertrofia");

    const form = pendingButton.closest("form");
    expect(form).not.toBeNull();
    if (form) fireEvent.submit(form);
    expect(putCalls()).toHaveLength(1);
    const body = JSON.parse(String(putCalls()[0][1]?.body));
    expect(body.cref).toBe("54321-G/SP");

    await act(async () => resolveSave(savedProfile({ cref: "54321-G/SP" })));
    const button = await screen.findByRole("button", { name: "Salvar perfil" });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Perfil atualizado com sucesso.",
    );
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("CREF")).toBeEnabled();
    expect(screen.getByLabelText("CPF")).toBeEnabled();
    expect(screen.getByLabelText("Telefone")).toBeEnabled();
    expect(screen.getByLabelText("Especialidade")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Atualizar dados" })).toBeEnabled();
  });

  it("refuses a saved profile that belongs to another profile id instead of showing success", async () => {
    mockProfileApi(() =>
      savedProfile({
        id: otherProfileId,
        cpf: "11144477735",
        cref: "54321-G/SP",
        telefone: "+5521988887777",
        especialidade: "Performance",
      }),
    );
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    submitForm();

    expect(
      await screen.findByText(
        "Não foi possível confirmar o perfil desta conta. Recarregue a página.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Perfil atualizado com sucesso.")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByLabelText("CPF")).toBeNull();
    expect(screen.queryByDisplayValue("111.444.777-35")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar perfil" })).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("maps 400 ProblemDetails field errors to inputs, preserves typed values and focuses the first invalid field", async () => {
    mockProfileApi(() =>
      problem(400, {
        code: "VALIDATION_FAILED",
        detail: "detalhe genérico do servidor",
        errors: {
          Cpf: ["CPF já usado por outro perfil."],
          Cref: ["CREF rejeitado pelo servidor."],
          Telefone: ["Telefone rejeitado pelo servidor."],
          Especialidade: ["Especialidade inválida."],
        },
      }),
    );
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    fireEvent.change(screen.getByLabelText("Telefone"), {
      target: { value: "(11) 98888-7777" },
    });
    submitForm();

    const summary = await screen.findByRole("alert");
    await waitFor(() =>
      expect(summary).toHaveTextContent("CPF já usado por outro perfil."),
    );
    expect(summary).toHaveTextContent("CPF: CPF já usado por outro perfil.");
    expect(summary).toHaveTextContent("CREF: CREF rejeitado pelo servidor.");
    expect(summary).toHaveTextContent("Telefone: Telefone rejeitado pelo servidor.");
    expect(summary).toHaveTextContent("Especialidade: Especialidade inválida.");

    const cpf = screen.getByLabelText("CPF");
    expect(cpf).toHaveAttribute("aria-invalid", "true");
    expect(cpf).toHaveAttribute("aria-describedby", "cpf-hint cpf-error");
    expect(screen.getByText("CPF já usado por outro perfil.")).toHaveAttribute(
      "id",
      "cpf-error",
    );
    expect(screen.getByLabelText("CREF")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Telefone")).toHaveAttribute("aria-invalid", "true");
    const especialidade = screen.getByLabelText("Especialidade");
    expect(especialidade).toHaveAttribute("aria-invalid", "true");
    expect(especialidade).toHaveAttribute("aria-errormessage", "especialidade-error");
    expect(screen.getByText("Especialidade inválida.")).toHaveAttribute(
      "id",
      "especialidade-error",
    );
    expect(cpf).toHaveFocus();
    expect(cpf).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 98888-7777");
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54322-G/SP" },
    });
    expect(screen.queryByText("CREF rejeitado pelo servidor.")).toBeNull();
    expect(screen.getByLabelText("CREF")).toHaveValue("54322-G/SP");
    expect(screen.getByText("CPF já usado por outro perfil.")).toBeVisible();
  });

  it.each([
    ["401", 401, {}, "Sua sessão expirou. Entre novamente para salvar o perfil."],
    ["403", 403, {}, "Você não tem permissão para alterar este perfil."],
    [
      "409 com detalhe",
      409,
      { code: "PROFILE_IDENTIFIER_CONFLICT", detail: "CPF ou CREF já está em uso." },
      "CPF ou CREF já está em uso.",
    ],
    [
      "409 sem detalhe",
      409,
      { code: "PROFILE_IDENTIFIER_CONFLICT" },
      "Já existe um perfil com o CPF ou CREF informado.",
    ],
    [
      "500",
      500,
      { detail: "stack trace secret" },
      "O serviço não pôde salvar o perfil agora. Tente novamente em instantes.",
    ],
  ] as [
    string,
    number,
    Record<string, unknown>,
    string,
  ][])("shows a clear %s message, preserves typed values and stays on the page", async (_label, status, body, message) => {
    mockProfileApi(() => problem(status, body));
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    submitForm();

    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(alert).toHaveTextContent(message));
    expect(alert).toHaveFocus();
    expect(alert).toHaveAttribute("tabindex", "-1");
    expect(alert).not.toHaveTextContent("stack trace secret");
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 99999-9999");
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("recovers from a network failure with the exact message and preserves values for retry", async () => {
    let attempt = 0;
    mockProfileApi(() => {
      attempt += 1;
      if (attempt === 1) throw new TypeError("network secret");
      return savedProfile({ cref: "54321-G/SP" });
    });
    renderEditor();
    await waitForLoaded();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    submitForm();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível salvar o perfil. Tente novamente.");
    expect(alert).toHaveFocus();
    expect(alert).not.toHaveTextContent("network secret");
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 99999-9999");
    expect(refresh).not.toHaveBeenCalled();

    submitForm();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Perfil atualizado com sucesso.",
    );
    expect(putCalls()).toHaveLength(2);
    expect(refresh).toHaveBeenCalledExactlyOnceWith();
  });

  it("keeps the form and announces Atualizando… during a manual refresh, then applies refreshed data", async () => {
    let gets = 0;
    let resolveRefresh: (response: Response) => void = () => {};
    fetchMock.mockImplementation(async (input) => {
      if (String(input) !== meEndpoint) {
        throw new Error(`Unexpected request: ${String(input)}`);
      }
      gets += 1;
      if (gets === 1) return Response.json(meResponse());
      return new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      });
    });
    renderEditor();
    await waitForLoaded();

    const refreshButton = screen.getByRole("button", { name: "Atualizar dados" });
    expect(refreshButton).toHaveClass("focus-visible:outline-2");
    fireEvent.click(refreshButton);

    const updating = await screen.findByText("Atualizando…");
    expect(updating).toHaveAttribute("role", "status");
    expect(updating).toHaveAttribute("aria-live", "polite");
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CPF")).toBeDisabled();
    expect(screen.getByLabelText("CREF")).toHaveValue("123456-G/SP");
    expect(screen.getByLabelText("Telefone")).toBeDisabled();
    expect(screen.getByLabelText("Especialidade")).toBeDisabled();
    expect(screen.queryByText("Carregando dados profissionais…")).toBeNull();
    expect(refreshButton).toBeDisabled();
    const form = screen.getByLabelText("CPF").closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeDisabled();
    expect(replace).not.toHaveBeenCalled();

    await act(async () => {
      resolveRefresh(
        Response.json(
          meResponse({
            personalProfile: {
              cpf: "11144477735",
              cref: "54321-G/SP",
              telefone: "+5521988887777",
              especialidade: "Performance",
            },
          }),
        ),
      );
    });

    await waitFor(() =>
      expect(screen.getByLabelText("CPF")).toHaveValue("111.444.777-35"),
    );
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(21) 98888-7777");
    expect(screen.getByLabelText("Especialidade")).toHaveValue("Performance");
    expect(screen.queryByText("Atualizando…")).toBeNull();
    expect(screen.getByRole("button", { name: "Atualizar dados" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
    expect(form).not.toHaveAttribute("aria-busy");
    expect(refresh).not.toHaveBeenCalled();
    expect(putCalls()).toHaveLength(0);
  });

  it("preserves the form and typed values when a manual refresh fails, with inline retry", async () => {
    let gets = 0;
    fetchMock.mockImplementation(async (input) => {
      if (String(input) !== meEndpoint) {
        throw new Error(`Unexpected request: ${String(input)}`);
      }
      gets += 1;
      if (gets === 1) return Response.json(meResponse());
      if (gets === 2) return new Response(null, { status: 503 });
      return Response.json(meResponse({ personalProfile: { cref: "54321-G/SP" } }));
    });
    renderEditor();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Atualizar dados" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível atualizar os dados profissionais. Tente novamente.",
    );
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CREF")).toHaveValue("123456-G/SP");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 99999-9999");
    expect(screen.queryByText("Atualizando…")).toBeNull();
    expect(screen.queryByText("Carregando dados profissionais…")).toBeNull();
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(retry).toHaveClass("focus-visible:outline-2");

    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("CPF")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 99999-9999");
    expect(gets).toBe(3);
    expect(putCalls()).toHaveLength(0);
  });

  it("disables the refresh-error retry with an accessible explanation once the user starts editing", async () => {
    let gets = 0;
    fetchMock.mockImplementation(async (input) => {
      if (String(input) !== meEndpoint) {
        throw new Error(`Unexpected request: ${String(input)}`);
      }
      gets += 1;
      if (gets === 1) return Response.json(meResponse());
      return new Response(null, { status: 503 });
    });
    renderEditor();
    await waitForLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Atualizar dados" }));
    const alert = await screen.findByRole("alert");
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(retry).toBeEnabled();
    expect(retry).not.toHaveAttribute("aria-describedby");

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    expect(retry).toBeDisabled();
    expect(retry).toHaveAttribute("aria-describedby", "refresh-hint");
    expect(retry).toHaveAttribute(
      "title",
      "Salve ou descarte suas alterações para atualizar os dados.",
    );
    expect(
      screen.getByText("Salve ou descarte suas alterações para atualizar os dados."),
    ).toHaveAttribute("id", "refresh-hint");
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");

    fireEvent.click(retry);
    await act(async () => {
      await Promise.resolve();
    });
    expect(gets).toBe(2);
  });

  it.each([
    ["CPF", "111.444.777-35", "529.982.247-25"],
    ["CREF", "54321-G/SP", "123456-G/SP"],
    ["Telefone", "(11) 98888-7777", "(11) 99999-9999"],
    ["Especialidade", "Performance", "Hipertrofia"],
  ])("disables Atualizar dados with an accessible explanation while %s has unsaved edits", async (label, changedValue, originalValue) => {
    mockProfileApi(() => savedProfile());
    renderEditor();
    await waitForLoaded();

    const refreshButton = screen.getByRole("button", { name: "Atualizar dados" });
    expect(refreshButton).toBeEnabled();
    expect(
      screen.queryByText("Salve ou descarte suas alterações para atualizar os dados."),
    ).toBeNull();

    fireEvent.change(screen.getByLabelText(label), {
      target: { value: changedValue },
    });

    expect(refreshButton).toBeDisabled();
    expect(refreshButton).toHaveAttribute("aria-describedby", "refresh-hint");
    expect(refreshButton).toHaveAttribute(
      "title",
      "Salve ou descarte suas alterações para atualizar os dados.",
    );
    const hint = screen.getByText(
      "Salve ou descarte suas alterações para atualizar os dados.",
    );
    expect(hint).toHaveAttribute("id", "refresh-hint");
    expect(hint).toBeVisible();
    expect(screen.getByLabelText(label)).toHaveValue(changedValue);

    fireEvent.click(refreshButton);
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Atualizando…")).toBeNull();
    expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();

    fireEvent.change(screen.getByLabelText(label), {
      target: { value: originalValue },
    });
    expect(refreshButton).toBeEnabled();
    expect(refreshButton).not.toHaveAttribute("aria-describedby");
    expect(
      screen.queryByText("Salve ou descarte suas alterações para atualizar os dados."),
    ).toBeNull();
    expect(putCalls()).toHaveLength(0);
  });

  it("re-enables Atualizar dados after a successful save and disables it again on a new edit", async () => {
    mockProfileApi(() => savedProfile({ cref: "54321-G/SP" }));
    renderEditor();
    await waitForLoaded();

    const refreshButton = screen.getByRole("button", { name: "Atualizar dados" });
    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "54321-G/SP" },
    });
    expect(refreshButton).toBeDisabled();
    fireEvent.click(refreshButton);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    submitForm();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Perfil atualizado com sucesso.",
    );
    expect(screen.getByLabelText("CREF")).toHaveValue("54321-G/SP");
    expect(screen.getByRole("button", { name: "Atualizar dados" })).toBeEnabled();
    expect(
      screen.queryByText("Salve ou descarte suas alterações para atualizar os dados."),
    ).toBeNull();

    fireEvent.change(screen.getByLabelText("CREF"), {
      target: { value: "12345-G/SP" },
    });
    const dirtyButton = screen.getByRole("button", { name: "Atualizar dados" });
    expect(dirtyButton).toBeDisabled();
    expect(
      screen.getByText("Salve ou descarte suas alterações para atualizar os dados."),
    ).toBeVisible();
    fireEvent.click(dirtyButton);
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url) === meEndpoint),
    ).toHaveLength(1);
    expect(putCalls()).toHaveLength(1);
  });

  it("keeps a stored specialty outside the onboarding options instead of dropping it", async () => {
    const custom = meResponse({ personalProfile: { especialidade: "Corrida" } });
    fetchMock.mockImplementation(async (input) =>
      String(input) === meEndpoint ? Response.json(custom) : savedProfile(),
    );
    renderEditor();
    await waitForLoaded();

    expect(screen.getByLabelText("Especialidade")).toHaveValue("Corrida");
  });

  it("does not render photo controls or call avatar endpoints when /api/me omits avatarSource", async () => {
    mockProfileApi(() => savedProfile());
    renderEditor();
    await waitForLoaded();

    expect(screen.queryByRole("region", { name: "Foto de perfil" })).toBeNull();
    expect(screen.queryByLabelText("Alterar foto")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(screen.queryByText("Foto de perfil")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([meEndpoint]);
    expect(fetchMock.mock.calls.some(([url]) => String(url) === avatarEndpoint)).toBe(
      false,
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "avatarSource desconhecido",
      { avatarSource: "NOVO", image: "https://cdn.example.test/avatar.webp" },
    ],
    ["avatarSource numérico", { avatarSource: 1, image: null }],
    ["avatarSource nulo", { avatarSource: null, image: null }],
    [
      "avatarSource ausente com image https",
      { image: "https://cdn.example.test/avatar.webp" },
    ],
    [
      "avatarSource ausente com image inválida",
      { image: "http://cdn.example.test/avatar.webp" },
    ],
  ] as [
    string,
    Record<string, unknown>,
  ][])("loads the editor without the photo section when avatarSource is invalid/missing (%s)", async (_label, userOverrides) => {
    const me = meResponse({ user: userOverrides });
    fetchMock.mockImplementation(async (input) => {
      if (String(input) === meEndpoint) return Response.json(me);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderEditor();
    await waitForLoaded();

    expect(screen.queryByRole("region", { name: "Foto de perfil" })).toBeNull();
    expect(screen.queryByLabelText("Alterar foto")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([url]) => String(url) === avatarEndpoint)).toBe(
      false,
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "http",
      { avatarSource: "GOOGLE", image: "http://cdn.example.test/avatar.webp" },
      "GOOGLE",
    ],
    ["relativa", { avatarSource: "CUSTOM", image: "/avatar.webp" }, "CUSTOM"],
    ["javascript", { avatarSource: "CUSTOM", image: "javascript:alert(1)" }, "CUSTOM"],
    ["vazia", { avatarSource: "CUSTOM", image: "" }, "CUSTOM"],
    ["numérica", { avatarSource: "CUSTOM", image: 42 }, "CUSTOM"],
    [
      "NONE com http",
      { avatarSource: "NONE", image: "http://cdn.example.test/avatar.webp" },
      "NONE",
    ],
  ] as [
    string,
    Record<string, unknown>,
    string,
  ][])("shows the photo section with initials fallback and controls when avatarSource is valid but image is invalid (%s)", async (_label, userOverrides, avatarSource) => {
    const me = meResponse({ user: userOverrides });
    fetchMock.mockImplementation(async (input) => {
      if (String(input) === meEndpoint) return Response.json(me);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderEditor();
    await waitForLoaded();

    const region = screen.getByRole("region", { name: "Foto de perfil" });
    expect(region).toHaveAttribute("data-avatar-source", avatarSource);
    expect(within(region).getByText("PN")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([url]) => String(url) === avatarEndpoint)).toBe(
      false,
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
  });

  it.each([
    ["GOOGLE", "https://lh3.googleusercontent.com/a/avatar.jpg"],
    ["CUSTOM", "https://cdn.example.test/avatar.webp"],
    ["NONE", null],
  ] as const)("renders the photo section when /api/me exposes avatarSource %s", async (avatarSource, image) => {
    const withPhoto = meResponse({ user: { avatarSource, image } });
    fetchMock.mockImplementation(async (input) => {
      if (String(input) === meEndpoint) return Response.json(withPhoto);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderEditor();
    await waitForLoaded();

    const region = screen.getByRole("region", { name: "Foto de perfil" });
    expect(region).toHaveAttribute("data-avatar-source", avatarSource);
    if (image) {
      const img = screen.getByRole("img", { name: "Foto de perfil de Personal Nodus" });
      expect(img).toHaveAttribute("src", image);
      expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
      expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
    } else {
      expect(screen.queryByRole("img")).toBeNull();
      expect(within(region).getByText("PN")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    }
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([url]) => String(url) === avatarEndpoint)).toBe(
      false,
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
  });

  it("uploads and removes the photo in the editor, updating the avatar and refreshing the router", async () => {
    const optimizedFile = new File([new Uint8Array(24)], "avatar.webp", {
      type: "image/webp",
    });
    optimizeAvatarImageMock.mockResolvedValue({
      file: optimizedFile,
      width: 512,
      height: 512,
      bytes: 24,
      type: "image/webp",
      originalBytes: 16,
    });
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === meEndpoint && (!init?.method || init.method === "GET")) {
        return Response.json(
          meResponse({ user: { avatarSource: "CUSTOM", image: null } }),
        );
      }
      if (url === avatarEndpoint && init?.method === "PUT") {
        return Response.json({
          image: "https://cdn.example.test/avatar.webp",
          avatarSource: "CUSTOM",
          updatedAt: avatarUpdatedAt,
        });
      }
      if (url === avatarEndpoint && init?.method === "DELETE") {
        return Response.json({
          image: null,
          avatarSource: "NONE",
          updatedAt: avatarUpdatedAt,
        });
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${url}`);
    });
    renderEditor();
    await waitForLoaded();
    expect(photoRegion()).toHaveAttribute("data-avatar-source", "CUSTOM");
    expect(screen.getByText("PN")).toBeInTheDocument();

    const input = screen.getByLabelText("Alterar foto");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "foto.png", { type: "image/png" })] },
    });

    expect(await screen.findByText("Foto de perfil atualizada.")).toHaveAttribute(
      "role",
      "status",
    );
    const img = await screen.findByRole("img", {
      name: "Foto de perfil de Personal Nodus",
    });
    expect(img).toHaveAttribute("src", "https://cdn.example.test/avatar.webp");
    expect(photoRegion()).toHaveAttribute("data-avatar-source", "CUSTOM");
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(optimizeAvatarImageMock).toHaveBeenCalledTimes(1);
    const avatarPut = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === avatarEndpoint && init?.method === "PUT",
    );
    expect(avatarPut).toBeDefined();
    expect(avatarPut?.[1]?.body).toBeInstanceOf(FormData);
    expect((avatarPut?.[1]?.body as FormData).get("file")).toBeInstanceOf(File);
    expect(putCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));

    expect(await screen.findByText("Foto de perfil removida.")).toHaveAttribute(
      "role",
      "status",
    );
    await waitFor(() => expect(screen.queryByRole("img")).toBeNull());
    expect(screen.getByText("PN")).toBeInTheDocument();
    expect(photoRegion()).toHaveAttribute("data-avatar-source", "NONE");
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(2);
    const avatarDelete = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === avatarEndpoint && init?.method === "DELETE",
    );
    expect(avatarDelete).toBeDefined();
    expect(putCalls()).toHaveLength(0);
  });
});

function photoRegion() {
  return screen.getByRole("region", { name: "Foto de perfil" });
}
