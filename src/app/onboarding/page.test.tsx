// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import OnboardingPage from "./page";

const fetchMock = vi.fn<typeof fetch>();
const assign = vi.fn();
const browserWindow = window;

beforeEach(() => {
  fetchMock.mockReset();
  assign.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "window",
    new Proxy(browserWindow, {
      get: (target, property) =>
        property === "location" ? { assign } : Reflect.get(target, property),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fillValidProfile() {
  fireEvent.change(screen.getByLabelText("CPF"), {
    target: { value: "529.982.247-25" },
  });
  fireEvent.change(screen.getByLabelText("CREF"), {
    target: { value: "123456-G/SP" },
  });
  fireEvent.change(screen.getByLabelText("Telefone"), {
    target: { value: "(11) 99999-9999" },
  });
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

function backspaceIn(input: HTMLInputElement) {
  const start = input.selectionStart ?? input.value.length;
  if (start <= 0) return;
  const nextValue = `${input.value.slice(0, start - 1)}${input.value.slice(start)}`;
  const nextCaret = start - 1;
  fireEvent.change(input, {
    target: {
      value: nextValue,
      selectionStart: nextCaret,
      selectionEnd: nextCaret,
    },
  });
}

it("uses the approved Sulco FitApp brand instead of the legacy NODUS FIT mark", () => {
  render(<OnboardingPage />);

  expect(screen.queryByText(/NODUS FIT/i)).toBeNull();
  const brandLink = screen.getByRole("link", { name: "Sulco FitApp" });
  expect(brandLink).toHaveAttribute("href", "/");
  const logo = brandLink.querySelector('img[src="/brand/sulco-fitapp-logo.png"]');
  expect(logo).not.toBeNull();
  expect(logo).toHaveAttribute("alt", "");
  expect(logo).toHaveAttribute("width", "427");
  expect(logo).toHaveAttribute("height", "181");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Complete seu perfil profissional",
  );
});

it("masks CPF, CREF and phone while pasting and editing in the field", () => {
  render(<OnboardingPage />);

  const cpf = screen.getByLabelText("CPF");
  expect(cpf).toHaveAttribute("placeholder", "529.982.247-25");
  fireEvent.change(cpf, { target: { value: "52998224725" } });
  expect(cpf).toHaveValue("529.982.247-25");
  fireEvent.change(cpf, { target: { value: "529.982.247-25" } });
  expect(cpf).toHaveValue("529.982.247-25");
  expect(cpf).toHaveAttribute("inputmode", "numeric");
  expect(cpf).toHaveAttribute("aria-describedby", "cpf-hint");

  const cref = screen.getByLabelText("CREF");
  fireEvent.change(cref, { target: { value: "54321-g/sp" } });
  expect(cref).toHaveValue("54321-G/SP");
  fireEvent.change(cref, { target: { value: "54321gsp" } });
  expect(cref).toHaveValue("54321GSP");
  fireEvent.change(cref, { target: { value: "1234g56" } });
  expect(cref).toHaveValue("1234G56");
  fireEvent.change(cref, { target: { value: "123456-GS" } });
  expect(cref).toHaveValue("123456-GS");
  expect(cref).toHaveAttribute("autocapitalize", "characters");

  const telefone = screen.getByLabelText("Telefone");
  fireEvent.change(telefone, { target: { value: "11999999999" } });
  expect(telefone).toHaveValue("(11) 99999-9999");
  fireEvent.change(telefone, { target: { value: "+55 (11) 99999-9999" } });
  expect(telefone).toHaveValue("(11) 99999-9999");
  expect(telefone).toHaveAttribute("inputmode", "numeric");
  expect(telefone).toHaveAttribute("type", "tel");
  expect(telefone).toHaveAttribute("autocomplete", "tel-national");
});

it("shows +55 as a fixed non-editable addon and announces the Brazilian code through the hint", () => {
  render(<OnboardingPage />);

  const telefone = screen.getByLabelText("Telefone") as HTMLInputElement;
  expect(telefone.tagName).toBe("INPUT");
  expect(telefone).toHaveValue("");
  expect(telefone).toHaveAttribute("type", "tel");
  expect(telefone).toHaveAttribute("inputmode", "numeric");
  expect(telefone).toHaveAttribute("autocomplete", "tel-national");
  expect(telefone).toHaveAttribute("placeholder", "(11) 99999-9999");
  expect(telefone).toHaveAttribute("aria-describedby", "telefone-hint");

  const addon = screen.getByText("+55");
  expect(addon.tagName).toBe("SPAN");
  expect(addon).toHaveAttribute("aria-hidden", "true");
  expect(addon).not.toHaveAttribute("tabindex");
  expect(addon).not.toHaveAttribute("contenteditable");
  expect(addon.closest("input, textarea, [contenteditable='true']")).toBeNull();
  expect(addon.parentElement).toContainElement(telefone);
  expect(addon).not.toBe(telefone);

  const hint = screen.getByText(/Código do Brasil \+55/);
  expect(hint).toHaveAttribute("id", "telefone-hint");
  expect(hint).toHaveTextContent(
    "Código do Brasil +55. Informe DDD e número, ex.: (11) 99999-9999.",
  );
});

it("keeps typed CREF separators and national phone intact character by character and submits the normalized payload", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);

  fireEvent.change(screen.getByLabelText("CPF"), {
    target: { value: "52998224725" },
  });

  const cref = screen.getByLabelText("CREF") as HTMLInputElement;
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
  for (const step of crefSteps) {
    expect(step.caret).toBe(step.value.length);
  }
  expect(cref).toHaveValue("123456-G/SP");
  fireEvent.blur(cref);
  expect(cref).not.toHaveAttribute("aria-invalid");

  const telefone = screen.getByLabelText("Telefone") as HTMLInputElement;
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
  for (const step of phoneSteps) {
    expect(step.value.includes("+")).toBe(false);
  }
  expect(phoneSteps[1]).toEqual({ value: "(11)", caret: 3 });
  expect(phoneSteps[phoneSteps.length - 1]).toEqual({
    value: "(11) 99999-9999",
    caret: 15,
  });
  expect(telefone).toHaveValue("(11) 99999-9999");
  fireEvent.blur(telefone);
  expect(telefone).not.toHaveAttribute("aria-invalid");

  submitForm();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body).toEqual({
    cpf: "52998224725",
    cref: "123456-G/SP",
    telefone: "+5511999999999",
    especialidade: "Hipertrofia",
  });
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("strips pasted +55 without duplicating and keeps local DDD 55 distinct", () => {
  render(<OnboardingPage />);
  const telefone = screen.getByLabelText("Telefone");

  fireEvent.change(telefone, { target: { value: "+5511999999999" } });
  expect(telefone).toHaveValue("(11) 99999-9999");
  fireEvent.change(telefone, { target: { value: "+55 (11) 99999-9999" } });
  expect(telefone).toHaveValue("(11) 99999-9999");
  fireEvent.change(telefone, { target: { value: "+5555999999999" } });
  expect(telefone).toHaveValue("(55) 99999-9999");
  fireEvent.change(telefone, { target: { value: "+55 (55) 99999-9999" } });
  expect(telefone).toHaveValue("(55) 99999-9999");
  fireEvent.change(telefone, { target: { value: "55999999999" } });
  expect(telefone).toHaveValue("(55) 99999-9999");
});

it("pastes a full +55 phone without duplicating and submits the normalized payload", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);
  fillValidProfile();
  const telefone = screen.getByLabelText("Telefone");

  fireEvent.change(telefone, { target: { value: "+5511999999999" } });
  expect(telefone).toHaveValue("(11) 99999-9999");

  submitForm();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body.telefone).toBe("+5511999999999");
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("does not turn partial + prefixes into a fake DDD and blocks submit", () => {
  render(<OnboardingPage />);
  fillValidProfile();
  const telefone = screen.getByLabelText("Telefone");

  for (const partial of ["+", "+5", "+55"]) {
    fireEvent.change(telefone, { target: { value: partial } });
    expect(telefone).toHaveValue("");
    fireEvent.blur(telefone);
    expect(telefone).toHaveAttribute("aria-invalid", "true");
    expect(telefone).toHaveAttribute("aria-describedby", "telefone-hint telefone-error");
    expect(screen.getByText("Informe o telefone.")).toHaveAttribute(
      "id",
      "telefone-error",
    );
  }

  submitForm();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(assign).not.toHaveBeenCalled();
});

it("blocks ambiguous 5511999999999 without + and focuses the phone input from the error summary", () => {
  render(<OnboardingPage />);
  fillValidProfile();
  const telefone = screen.getByLabelText("Telefone");

  fireEvent.change(telefone, { target: { value: "5511999999999" } });
  expect(telefone).toHaveValue("(55) 11999-9999");

  submitForm();
  expect(fetchMock).not.toHaveBeenCalled();
  const summary = screen.getByRole("alert");
  expect(summary).toHaveTextContent(
    "Telefone: Celular deve ter 9 dígitos começando por 9.",
  );
  fireEvent.click(within(summary).getByRole("link", { name: /Telefone/ }));
  expect(telefone).toHaveFocus();
});

it("keeps editing and backspace working on the national phone field", () => {
  render(<OnboardingPage />);
  const telefone = screen.getByLabelText("Telefone") as HTMLInputElement;

  const steps = typeInto(telefone, "11999999999");
  expect(steps[steps.length - 1]).toEqual({ value: "(11) 99999-9999", caret: 15 });

  backspaceIn(telefone);
  expect(telefone).toHaveValue("(11) 9999-9999");
  expect(telefone.selectionStart).toBe(14);

  const retyped = typeInto(telefone, "9");
  expect(retyped).toEqual([{ value: "(11) 99999-9999", caret: 15 }]);

  telefone.setSelectionRange(6, 6);
  backspaceIn(telefone);
  expect(telefone).toHaveValue("(11) 9999-9999");
});

it("keeps a typed local DDD 55 without + and submits the canonical +55 payload", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);

  fireEvent.change(screen.getByLabelText("CPF"), {
    target: { value: "52998224725" },
  });
  fireEvent.change(screen.getByLabelText("CREF"), {
    target: { value: "123456-G/SP" },
  });
  const telefone = screen.getByLabelText("Telefone") as HTMLInputElement;
  const phoneSteps = typeInto(telefone, "55999999999");
  expect(phoneSteps.some((step) => step.value.includes("+"))).toBe(false);
  expect(phoneSteps[phoneSteps.length - 1]).toEqual({
    value: "(55) 99999-9999",
    caret: 15,
  });

  submitForm();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body.telefone).toBe("+5555999999999");
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("validates on blur and links each field error through aria-describedby/aria-invalid", () => {
  render(<OnboardingPage />);

  const cpf = screen.getByLabelText("CPF");
  fireEvent.change(cpf, { target: { value: "123" } });
  fireEvent.blur(cpf);

  expect(cpf).toHaveAttribute("aria-invalid", "true");
  expect(cpf).toHaveAttribute("aria-describedby", "cpf-hint cpf-error");
  expect(screen.getByText("CPF deve conter 11 dígitos.")).toHaveAttribute(
    "id",
    "cpf-error",
  );
  expect(screen.queryByRole("alert")).toBeNull();

  fireEvent.change(cpf, { target: { value: "52998224725" } });
  expect(cpf).not.toHaveAttribute("aria-invalid");
  expect(screen.queryByText("CPF deve conter 11 dígitos.")).toBeNull();
});

it("blocks invalid submit, does not call the API and shows a focusable error summary", () => {
  render(<OnboardingPage />);

  submitForm();

  expect(fetchMock).not.toHaveBeenCalled();
  expect(assign).not.toHaveBeenCalled();
  const summary = screen.getByRole("alert");
  expect(summary).toHaveFocus();
  expect(summary).toHaveTextContent("Revise os campos para continuar:");
  expect(summary).toHaveTextContent("CPF: Informe o CPF.");
  expect(summary).toHaveTextContent("CREF: Informe o CREF.");
  expect(summary).toHaveTextContent("Telefone: Informe o telefone.");
  for (const label of ["CPF", "CREF", "Telefone"]) {
    expect(screen.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
  }

  fireEvent.click(within(summary).getByRole("link", { name: /CPF/ }));
  expect(screen.getByLabelText("CPF")).toHaveFocus();
});

it("blocks submit with only one invalid field and sends nothing", () => {
  render(<OnboardingPage />);
  fillValidProfile();
  fireEvent.change(screen.getByLabelText("CREF"), { target: { value: "AB" } });

  submitForm();

  expect(fetchMock).not.toHaveBeenCalled();
  const summary = screen.getByRole("alert");
  expect(summary).toHaveTextContent("CREF: CREF deve ter entre 3 e 20 caracteres.");
  expect(summary).not.toHaveTextContent("CPF:");
  expect(summary).not.toHaveTextContent("Telefone:");
  expect(screen.getByLabelText("CPF")).not.toHaveAttribute("aria-invalid");
  expect(screen.getByLabelText("CREF")).toHaveAttribute("aria-invalid", "true");
});

it("blocks submit for invalid CPF check digits or repeated sequences without calling fetch", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);
  fillValidProfile();

  const cpf = screen.getByLabelText("CPF");
  fireEvent.change(cpf, { target: { value: "529.982.247-24" } });
  submitForm();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "CPF: CPF inválido. Confira os números.",
  );

  fireEvent.change(cpf, { target: { value: "11111111111" } });
  expect(cpf).toHaveValue("111.111.111-11");
  submitForm();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "CPF: CPF inválido. Confira os números.",
  );

  fireEvent.change(cpf, { target: { value: "529.982.247-15" } });
  submitForm();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "CPF: CPF inválido. Confira os números.",
  );

  fireEvent.change(cpf, { target: { value: "529.982.247-25" } });
  submitForm();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body.cpf).toBe("52998224725");
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("submits the normalized payload and navigates to the canonical roster", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);

  fireEvent.change(screen.getByLabelText("CPF"), {
    target: { value: "529.982.247-25" },
  });
  fireEvent.change(screen.getByLabelText("CREF"), {
    target: { value: " 54321-g/sp " },
  });
  fireEvent.change(screen.getByLabelText("Telefone"), {
    target: { value: "+55 (11) 99999-9999" },
  });
  fireEvent.change(screen.getByLabelText("Especialidade"), {
    target: { value: "Performance" },
  });

  submitForm();

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/backend/v1/me/personal-profile");
  expect(init?.method).toBe("PUT");
  expect(init?.credentials).toBe("include");
  expect(init?.headers).toEqual({ "content-type": "application/json" });
  expect(JSON.parse(String(init?.body))).toEqual({
    cpf: "52998224725",
    cref: "54321-G/SP",
    telefone: "+5511999999999",
    especialidade: "Performance",
  });
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("shows a backend conflict detail, keeps the form usable and allows retry", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        code: "PROFILE_IDENTIFIER_CONFLICT",
        detail: "CPF ou CREF já está em uso.",
      }),
      { status: 409, headers: { "content-type": "application/json" } },
    ),
  );
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);
  fillValidProfile();

  submitForm();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "CPF ou CREF já está em uso.",
  );
  expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
  expect(assign).not.toHaveBeenCalled();

  submitForm();
  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("maps backend field errors to the alert message and hides sensitive details", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        errors: { Cpf: ["CPF rejeitado pelo servidor."] },
        detail: "detalhe genérico",
      }),
      { status: 400, headers: { "content-type": "application/json" } },
    ),
  );
  render(<OnboardingPage />);
  fillValidProfile();

  submitForm();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "CPF rejeitado pelo servidor.",
  );
  expect(assign).not.toHaveBeenCalled();
});

it("recovers from network failure and navigates to the canonical roster after retry", async () => {
  fetchMock.mockRejectedValueOnce(new Error("network secret"));
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<OnboardingPage />);
  fillValidProfile();

  submitForm();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível salvar o perfil. Tente novamente.",
  );
  expect(screen.getByRole("button", { name: "Salvar perfil" })).toBeEnabled();
  expect(assign).not.toHaveBeenCalled();

  submitForm();

  await waitFor(() =>
    expect(assign).toHaveBeenCalledExactlyOnceWith("/personal/students"),
  );
});

it("keeps the onboarding card below the iOS status bar area", () => {
  render(<OnboardingPage />);

  expect(screen.getByRole("main")).toHaveClass(
    "pb-10",
    "pt-[calc(2.5rem+env(safe-area-inset-top))]",
  );
});
