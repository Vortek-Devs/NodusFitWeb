// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccessAuthClient } from "./access-auth-client";

const client = vi.hoisted(() => ({
  useSession: vi.fn(),
  signIn: { email: vi.fn(), social: vi.fn() },
  signUp: { email: vi.fn() },
  sendVerificationEmail: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));
const fetchMock = vi.fn();
const replace = vi.fn();
const assign = vi.fn();
const canonical = (overrides = {}) => ({
  user: {
    userId: "student-1",
    email: "student@example.com",
    name: "Student",
    role: "ALUNO",
    emailVerified: true,
    isActive: true,
    isBanned: false,
    personalProfileId: null,
    studentProfileId: null,
    ...overrides,
  },
  personalProfile: null,
  studentProfile: null,
  onboarding: { required: false, missingFields: [] },
});
beforeEach(() => {
  vi.clearAllMocks();
  client.useSession.mockReturnValue({ isPending: false, data: null });
  client.signIn.email.mockReset();
  client.sendVerificationEmail.mockReset();
  client.sendVerificationEmail.mockResolvedValue({ data: { status: true } });
  window.sessionStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "window",
    new Proxy(window, {
      get: (target, property) =>
        property === "location" ? { replace, assign } : Reflect.get(target, property),
    }),
  );
  window.matchMedia = vi.fn().mockReturnValue({ matches: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps role and panel tab touch targets at least 44px high", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css).toMatch(/\.auth-role-toggle button\s*\{[^}]*min-height:\s*44px;/);
  expect(css).toMatch(/\.auth-tabs button\s*\{[^}]*min-height:\s*44px;/);
  expect(css).toMatch(/\.auth-submit\[aria-busy="true"\] \.auth-spinner\s*\{/);
  expect(css).not.toMatch(/\.auth-submit:disabled \.auth-spinner/);
  expect(css).not.toMatch(/--auth-mint/);
  expect(css).not.toMatch(/\.auth-form-panel\s*\{[^}]*overflow-y:\s*auto/);
  expect(css).toMatch(/\.password-toggle\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
});

it("shows the submit spinner only while login is pending", async () => {
  let rejectLogin: (reason?: unknown) => void = () => {};
  client.signIn.email.mockReturnValue(
    new Promise((_, reject) => {
      rejectLogin = reject;
    }),
  );
  const { container } = render(
    <AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />,
  );
  const spinner = container.querySelector(".auth-spinner");

  expect(spinner).toBeNull();
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), {
    target: { value: "Password1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));

  await waitFor(() => expect(client.signIn.email).toHaveBeenCalled());
  const pendingButton = await screen.findByRole("button", { name: "Processando" });
  expect(pendingButton).toBeDisabled();
  expect(pendingButton).toHaveAttribute("aria-busy", "true");
  expect(container.querySelector(".auth-spinner")).not.toBeNull();

  await act(async () => rejectLogin(new Error("network unavailable")));

  const idleButton = await screen.findByRole("button", { name: "Entrar no painel" });
  expect(idleButton).toBeEnabled();
  expect(idleButton).toHaveAttribute("aria-busy", "false");
  expect(container.querySelector(".auth-spinner")).toBeNull();
});

async function login() {
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));
  await screen.findByRole("heading", { name: "Confirme seu e-mail" });
}
it("unverified login sends verification once automatically, exposes manual resend and announces success", async () => {
  client.signIn.email.mockResolvedValue({
    error: { code: "EMAIL_NOT_VERIFIED", message: "raw secret" },
  });
  let finish: (value: unknown) => void = () => {};
  client.sendVerificationEmail
    .mockResolvedValueOnce({ data: { status: true } })
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  await login();
  expect(client.sendVerificationEmail).toHaveBeenCalledTimes(1);
  expect(client.sendVerificationEmail).toHaveBeenCalledWith({
    email: "person@example.com",
    callbackURL: "/acesso?perfil=personal&emailVerificado=1",
  });
  fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
  expect(screen.getByRole("button", { name: "Solicitando..." })).toBeDisabled();
  expect(client.sendVerificationEmail).toHaveBeenCalledTimes(2);
  await act(async () => finish({ data: { status: true } }));
  expect(
    await screen.findByText("Solicitação recebida. Verifique sua caixa de entrada."),
  ).toHaveAttribute("aria-live", "polite");
  expect(assign).not.toHaveBeenCalled();
});
it("personal signup renders confirmation instead of redirect", async () => {
  client.signUp.email.mockResolvedValue({ data: { user: { id: "personal-1" } } });
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
  for (const [label, value] of [
    ["Nome", "Marcos"],
    ["Sobrenome", "Pereira"],
    ["Email profissional", "person@example.com"],
  ])
    fireEvent.change(screen.getByLabelText(label), {
      target: { value },
    });
  expect(screen.queryByLabelText("WhatsApp")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  expect(
    screen.getByText(/dados profissionais serão solicitados no onboarding/i),
  ).toBeVisible();
  expect(screen.queryByLabelText(/CREF/i)).toBeNull();
  expect(screen.queryByLabelText("Especialidade")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.change(screen.getByLabelText("Confirmar senha"), {
    target: { value: "Password1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  expect(
    await screen.findByRole("heading", { name: "Confirme seu e-mail" }),
  ).toBeVisible();
  expect(client.sendVerificationEmail).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(assign).not.toHaveBeenCalled();
});
it("verified callback accepts once in StrictMode and replaces token history", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1", email: "student@example.com" } },
  });
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/backend/me" ? Response.json(canonical()) : Response.json({}),
  );
  render(
    <StrictMode>
      <AccessAuthClient
        initialRole="aluno"
        invite={{ status: "valid" }}
        token="Abc_123"
        emailVerifiedCallback
      />
    </StrictMode>,
  );
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/student"));
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    "/api/backend/me",
    "/api/registration-invites/accept",
  ]);
});
it("finishes a used invite for the same authenticated student after response loss", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1", email: "student@example.com" } },
  });
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/backend/me") return Response.json(canonical());
    if (url === "/api/registration-invites/prepare")
      return Response.json({ code: "INVITE_USED" }, { status: 410 });
    if (url === "/api/registration-invites/accept")
      return Response.json({ accepted: true });
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "invalid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/student"));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/api/backend/me",
    "/api/registration-invites/accept",
  ]);
});
it.each([
  { emailVerified: false },
  { isActive: false },
  { isBanned: true },
  { role: "ADMIN" },
  { userId: "other" },
])("forged callback cannot accept unavailable canonical account %j", async (flags) => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1", email: "student@example.com" } },
  });
  fetchMock.mockResolvedValue(Response.json(canonical(flags)));
  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  expect(
    await screen.findByText("Não foi possível confirmar seu acesso. Tente novamente."),
  ).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});
it("acceptance failure stays inline", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1" } },
  });
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/backend/me"
      ? Response.json(canonical())
      : url.endsWith("accept")
        ? Response.json({ detail: "Convite expirado." }, { status: 410 })
        : Response.json({}),
  );
  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  expect(await screen.findByText("Convite expirado.")).toBeVisible();
  expect(replace).not.toHaveBeenCalled();
});
it("Google starts native provider navigation without racing to callback", async () => {
  client.signIn.social.mockResolvedValue({
    data: { url: "https://accounts.google.com" },
  });
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Entrar com Google" }));
  expect(await screen.findByText("Redirecionando para o Google.")).toBeVisible();
  expect(client.signIn.social).toHaveBeenCalledWith({
    provider: "google",
    callbackURL: "/acesso?perfil=personal",
    errorCallbackURL: "/acesso?perfil=personal&oauthFluxo=login",
    requestSignUp: false,
  });
  expect(assign).not.toHaveBeenCalled();
});
it("pending query uses session email for resend", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1", email: "actual@example.com" } },
  });
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      verificationPending
    />,
  );
  expect(await screen.findByText(/actual@example.com/)).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("ignores login response after switching role", async () => {
  let finish: (value: unknown) => void = () => {};
  client.signIn.email.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  fetchMock.mockResolvedValue(
    Response.json(canonical({ userId: "personal-1", role: "PERSONAL" })),
  );
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));
  await waitFor(() => expect(client.signIn.email).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Aluno" }));
  await act(async () => finish({ data: { user: { id: "personal-1" } } }));
  expect(assign).not.toHaveBeenCalled();
});

it("session identity change during acceptance prevents navigation", async () => {
  let finish: (value: Response) => void = () => {};
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1" } },
  });
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/backend/me"
      ? Response.json(canonical())
      : new Promise<Response>((resolve) => {
          finish = resolve;
        }),
  );
  const view = render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  client.useSession.mockReturnValue({ isPending: false, data: null });
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await act(async () => finish(Response.json({})));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toBe("/api/registration-invites/accept");
  expect(replace).not.toHaveBeenCalled();
});

it("Google student callback uses the same canonical safety and completion", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1" } },
  });
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/backend/me" ? Response.json(canonical()) : Response.json({}),
  );
  render(
    <AccessAuthClient initialRole="aluno" invite={{ status: "valid" }} token="Abc_123" />,
  );
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/student"));
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    "/api/backend/me",
    "/api/registration-invites/accept",
  ]);
});

it("canonical failure remains inline and does not invent a redirect", async () => {
  client.useSession.mockReturnValue({
    isPending: false,
    data: { user: { id: "student-1" } },
  });
  fetchMock.mockRejectedValue(new Error("provider secret"));
  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  expect(
    await screen.findByText("Não foi possível confirmar seu acesso. Tente novamente."),
  ).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});

it("does not accept the same identity and token again after session remount", async () => {
  const session = { isPending: false, data: { user: { id: "student-1" } } };
  client.useSession.mockReturnValue(session);
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/backend/me" ? Response.json(canonical()) : Response.json({}),
  );
  const view = render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  client.useSession.mockReturnValue({ isPending: false, data: null });
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  client.useSession.mockReturnValue(session);
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(2));
  expect(
    fetchMock.mock.calls.filter((call) => call[0] === "/api/registration-invites/accept"),
  ).toHaveLength(1);
});

it("retries a lost acceptance response after same identity remount", async () => {
  const session = { isPending: false, data: { user: { id: "student-1" } } };
  client.useSession.mockReturnValue(session);
  let acceptances = 0;
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/backend/me") return Response.json(canonical());
    if (url === "/api/registration-invites/accept") {
      acceptances += 1;
      if (acceptances === 1) throw new Error("lost-response-secret");
      return Response.json({ accepted: true });
    }
    if (url === "/api/registration-invites/prepare")
      return Response.json({ code: "INVITE_USED" }, { status: 410 });
    throw new Error(`Unexpected request: ${url}`);
  });
  const element = (
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />
  );
  const view = render(element);
  expect(
    await screen.findByText("Não foi possível aceitar o convite. Tente novamente."),
  ).toBeVisible();
  client.useSession.mockReturnValue({ isPending: false, data: null });
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  client.useSession.mockReturnValue(session);
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  expect(replace).toHaveBeenCalledWith("/student");
  expect(acceptances).toBe(2);
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    "/api/backend/me",
    "/api/registration-invites/accept",
    "/api/backend/me",
    "/api/registration-invites/accept",
  ]);
});

it("reuses acceptance already in flight across same identity remount", async () => {
  const session = { isPending: false, data: { user: { id: "student-1" } } };
  client.useSession.mockReturnValue(session);
  let finishAcceptance: (response: Response) => void = () => {};
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/backend/me") return Response.json(canonical());
    if (url === "/api/registration-invites/accept")
      return new Promise<Response>((resolve) => {
        finishAcceptance = resolve;
      });
    return Response.json({});
  });
  const view = render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  client.useSession.mockReturnValue({ isPending: false, data: null });
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  client.useSession.mockReturnValue(session);
  view.rerender(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      emailVerifiedCallback
    />,
  );
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  await act(async () => finishAcceptance(Response.json({})));
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  expect(
    fetchMock.mock.calls.filter((call) => call[0] === "/api/registration-invites/accept"),
  ).toHaveLength(1);
});

it("resend failure remains announced and re-enables the action", async () => {
  client.signIn.email.mockResolvedValue({ error: { code: "EMAIL_NOT_VERIFIED" } });
  client.sendVerificationEmail.mockRejectedValue(new Error("secret"));
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  await login();
  fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
  expect(
    await screen.findByText(
      "Não foi possível solicitar um novo e-mail. Tente novamente.",
    ),
  ).toHaveAttribute("aria-live", "polite");
  expect(screen.getByRole("button", { name: "Reenviar e-mail" })).toBeEnabled();
  expect(client.sendVerificationEmail).toHaveBeenCalledTimes(2);
});

it.each([
  "conta-indisponivel",
  "acesso-negado",
])("account query %s uses fixed safe copy", (error) => {
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      accountError={error}
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    error === "conta-indisponivel"
      ? "Sua conta está indisponível."
      : "Você não tem permissão",
  );
});

it("auto-resumes explicit Google signup after login lands signup_disabled", async () => {
  client.signIn.social.mockResolvedValue({
    data: { url: "https://accounts.google.com" },
  });
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      oauthError="signup_disabled"
      oauthFlow="login"
    />,
  );

  expect(client.signIn.social).toHaveBeenCalledWith({
    provider: "google",
    callbackURL: "/acesso?perfil=personal",
    errorCallbackURL: "/acesso?perfil=personal&oauthFluxo=signup",
    requestSignUp: true,
    additionalData: { nodusSignupIntent: "personal" },
  });
  expect(await screen.findByText("Redirecionando para o Google.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Criar conta com Google" })).toBeVisible();
  expect(screen.getByLabelText("Email profissional")).toHaveValue("");
});

it("falls back to the manual register tab when Google signup was already auto-resumed", () => {
  window.sessionStorage.setItem("sulco-google-signup-auto:personal", "1");
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      oauthError="signup_disabled"
      oauthFlow="login"
    />,
  );

  expect(client.signIn.social).not.toHaveBeenCalled();
  expect(screen.getByRole("tab", { name: "Criar conta" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    screen.getByText("Conclua a criação da sua conta para continuar com o Google."),
  ).toHaveAttribute("role", "status");
  expect(screen.getByRole("button", { name: "Criar conta com Google" })).toBeEnabled();
});

it("auto-resumes student Google signup only when a valid invite is available", async () => {
  client.signIn.social.mockResolvedValue({
    data: { url: "https://accounts.google.com" },
  });
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/registration-invites/prepare" ? Response.json({}) : Response.json({}),
  );
  const { unmount } = render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "valid" }}
      token="Abc_123"
      oauthError="signup_disabled"
      oauthFlow="login"
    />,
  );
  await waitFor(() =>
    expect(client.signIn.social).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "google",
        requestSignUp: true,
        additionalData: expect.objectContaining({ nodusSignupIntent: "student" }),
      }),
    ),
  );
  unmount();

  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "missing" }}
      oauthError="signup_disabled"
      oauthFlow="login"
    />,
  );
  expect(screen.getByRole("tab", { name: "Entrar" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    screen.getByText(
      "Use o link de convite do seu personal para criar sua conta de aluno.",
    ),
  ).toBeVisible();
  expect(client.signIn.social).toHaveBeenCalledTimes(1);
});

it("keeps signup errors generic and stays on the signup flow", () => {
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      oauthError="account_not_linked"
      oauthFlow="signup"
    />,
  );
  expect(screen.getByRole("tab", { name: "Criar conta" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Não foi possível concluir o acesso com Google. Tente novamente.",
  );
  expect(screen.getByRole("alert").textContent).not.toMatch(/conta|existe|vincul/i);
});

it("offers generic login failure and preserves only the typed email on signup", async () => {
  client.signIn.email.mockResolvedValue({
    error: { code: "INVALID_EMAIL_OR_PASSWORD", message: "User not found" },
  });
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Secret123" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "Não foi possível autenticar. Confira os dados e tente novamente.",
  );
  expect(alert.textContent).not.toContain("Secret123");
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

  expect(screen.getByRole("tab", { name: "Criar conta" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByLabelText("Email profissional")).toHaveValue("person@example.com");
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Person" } });
  fireEvent.change(screen.getByLabelText("Sobrenome"), { target: { value: "Test" } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  expect(screen.getByLabelText("Senha")).toHaveValue("");
  expect(screen.getByLabelText("Confirmar senha")).toHaveValue("");
});

it("announces an unavailable invite service without claiming the invite expired", () => {
  render(
    <AccessAuthClient
      initialRole="aluno"
      invite={{ status: "unavailable" }}
      token="Abc_123"
    />,
  );
  expect(screen.getByText("Serviço de convite indisponível")).toBeVisible();
  expect(
    screen.getByText(
      "Não foi possível validar o convite agora. Tente novamente em instantes.",
    ),
  ).toBeVisible();
  expect(screen.queryByText(/expirado|inválido/i)).toBeNull();
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
});

it("does not offer account creation for an accepted-credential role mismatch", async () => {
  client.signIn.email.mockImplementation(async () => {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: "person-1" } },
    });
    return { data: { user: { id: "person-1" } } };
  });
  fetchMock.mockResolvedValue(
    Response.json(
      canonical({
        userId: "person-1",
        role: "PERSONAL",
        personalProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
        studentProfileId: null,
      }),
    ),
  );
  render(
    <AccessAuthClient initialRole="aluno" invite={{ status: "valid" }} token="Abc_123" />,
  );
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar e treinar" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Este convite só pode ser aceito por uma conta de aluno.",
  );
  expect(screen.queryByRole("button", { name: "Criar conta" })).toBeNull();
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  expect(assign).not.toHaveBeenCalled();
});

it("does not offer account creation when canonical /me is unavailable", async () => {
  client.signIn.email.mockImplementation(async () => {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: "person-1" } },
    });
    return { data: { user: { id: "person-1" } } };
  });
  fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível confirmar seu acesso. Tente novamente.",
  );
  expect(screen.queryByRole("button", { name: "Criar conta" })).toBeNull();
  const retry = screen.getByRole("button", { name: "Tentar novamente" });
  fireEvent.click(retry);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(assign).not.toHaveBeenCalled();
});

it("does not show a fake retry before any session exists or on signup errors", async () => {
  client.signIn.email.mockRejectedValue(new Error("network down"));
  const loginView = render(
    <AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />,
  );
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível confirmar seu acesso. Tente novamente.",
  );
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Criar conta" })).toBeNull();
  loginView.unmount();

  client.signUp.email.mockResolvedValue({
    error: { code: "FAILED", message: "provider secret" },
  });
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
  for (const [label, value] of [
    ["Nome", "Marcos"],
    ["Sobrenome", "Pereira"],
    ["Email profissional", "person@example.com"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
  fireEvent.change(screen.getByLabelText("Confirmar senha"), {
    target: { value: "Password1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível autenticar. Confira os dados e tente novamente.",
  );
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
});

it("moves focus to the heading and announces the signup step", async () => {
  client.signIn.email.mockResolvedValue({
    error: { code: "INVALID_EMAIL_OR_PASSWORD", message: "User not found" },
  });
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.change(screen.getByLabelText("Email profissional"), {
    target: { value: "person@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Secret123" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar no painel" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

  expect(
    await screen.findByText(
      "Etapa de cadastro aberta. Preencha os dados para criar sua conta.",
    ),
  ).toHaveAttribute("role", "status");
  await waitFor(() => {
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Crie sua conta." }),
    );
  });
});

it("supports APG arrow/Home/End keyboard navigation and associates the tabpanel", () => {
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  const loginTab = screen.getByRole("tab", { name: "Entrar" });
  const registerTab = screen.getByRole("tab", { name: "Criar conta" });
  const panel = screen.getByRole("tabpanel");

  expect(loginTab).toHaveAttribute("tabindex", "0");
  expect(loginTab).toHaveAttribute("aria-controls", panel.id);
  expect(registerTab).toHaveAttribute("tabindex", "-1");
  expect(panel).toHaveAttribute("aria-labelledby", loginTab.id);

  loginTab.focus();
  fireEvent.keyDown(loginTab, { key: "ArrowRight" });
  expect(registerTab).toHaveAttribute("aria-selected", "true");
  expect(registerTab).toHaveAttribute("tabindex", "0");
  expect(loginTab).toHaveAttribute("tabindex", "-1");
  expect(document.activeElement).toBe(registerTab);
  expect(panel).toHaveAttribute("aria-labelledby", registerTab.id);

  fireEvent.keyDown(registerTab, { key: "Home" });
  expect(loginTab).toHaveAttribute("aria-selected", "true");
  expect(document.activeElement).toBe(loginTab);

  fireEvent.keyDown(loginTab, { key: "End" });
  expect(registerTab).toHaveAttribute("aria-selected", "true");
  expect(document.activeElement).toBe(registerTab);

  fireEvent.keyDown(registerTab, { key: "ArrowLeft" });
  expect(loginTab).toHaveAttribute("aria-selected", "true");
  expect(document.activeElement).toBe(loginTab);
});

it("reveals step 2 and step 3 content mounted after the initial reveal scan", async () => {
  // Sem IO no jsdom e sem reduced-motion: a varredura tardia (MutationObserver)
  // deve revelar etapas montadas depois do mount, nao deixa-las invisiveis.
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  vi.stubGlobal("IntersectionObserver", undefined);
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
  for (const [label, value] of [
    ["Nome", "Marcos"],
    ["Sobrenome", "Pereira"],
    ["Email profissional", "person@example.com"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

  const step2Text = await screen.findByText(
    /dados profissionais serão solicitados no onboarding/i,
  );
  await waitFor(() => expect(step2Text.closest(".auth-step")).toHaveClass("in"));

  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  const password = await screen.findByLabelText("Senha");
  await waitFor(() => expect(password.closest(".auth-step")).toHaveClass("in"));
});

it("reveals late steps immediately under prefers-reduced-motion without an observer", async () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true });
  vi.stubGlobal("IntersectionObserver", undefined);
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
  for (const [label, value] of [
    ["Nome", "Ana"],
    ["Sobrenome", "Costa"],
    ["Email profissional", "ana@example.com"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

  const step2Text = await screen.findByText(
    /dados profissionais serão solicitados no onboarding/i,
  );
  await waitFor(() => expect(step2Text.closest(".auth-step")).toHaveClass("in"));
});

it("keeps signup_disabled recovery steps visible without assuming a Google email", async () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  vi.stubGlobal("IntersectionObserver", undefined);
  client.signIn.social.mockResolvedValue({
    data: { url: "https://accounts.google.com" },
  });
  render(
    <AccessAuthClient
      initialRole="personal"
      invite={{ status: "missing" }}
      oauthError="signup_disabled"
      oauthFlow="login"
    />,
  );

  expect(client.signIn.social).toHaveBeenCalledWith(
    expect.objectContaining({ requestSignUp: true }),
  );
  expect(screen.getByLabelText("Email profissional")).toHaveValue("");
  for (const [label, value] of [
    ["Nome", "Marcos"],
    ["Sobrenome", "Pereira"],
    ["Email profissional", "person@example.com"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

  const step2Text = await screen.findByText(
    /dados profissionais serão solicitados no onboarding/i,
  );
  await waitFor(() => expect(step2Text.closest(".auth-step")).toHaveClass("in"));
});

it("points both forgot password links to the recovery page of the active role", () => {
  render(<AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />);
  expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute(
    "href",
    "/recuperar-senha?perfil=personal",
  );
  fireEvent.click(screen.getByRole("button", { name: "Aluno" }));
  expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute(
    "href",
    "/recuperar-senha?perfil=aluno",
  );
});

it("offers the install button inside the access content for Personal and Aluno themes", () => {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  });
  Object.defineProperty(window.navigator, "platform", { configurable: true, value: "" });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: 5,
  });
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: false,
  });
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
  })) as unknown as typeof window.matchMedia;

  const { container } = render(
    <AccessAuthClient initialRole="personal" invite={{ status: "missing" }} />,
  );
  const main = container.querySelector("main.auth-vor70");
  expect(main).toHaveAttribute("data-pwa-access-content");
  // Alvo persistente para onde o foco vai se o app for instalado com o foco no CTA.
  expect(container.querySelector("#auth-panel-heading")).toHaveAttribute(
    "tabindex",
    "-1",
  );

  const personalButton = screen.getByRole("button", { name: "Instalar app" });
  expect(main).toContainElement(personalButton);
  expect(personalButton).toHaveClass("auth-install-trigger", "dark");

  fireEvent.click(screen.getByRole("button", { name: "Aluno" }));
  expect(main).toHaveAttribute("data-role", "aluno");
  const alunoButton = screen.getByRole("button", { name: "Instalar app" });
  expect(alunoButton).toHaveClass("auth-install-trigger", "light");
  expect(main).toContainElement(alunoButton);
});
