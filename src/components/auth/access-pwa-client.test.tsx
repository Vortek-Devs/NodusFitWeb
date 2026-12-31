// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessPwaClient } from "./access-pwa-client";

const client = vi.hoisted(() => ({
  useSession: vi.fn(),
  signIn: { email: vi.fn(), social: vi.fn() },
  signUp: { email: vi.fn() },
  sendVerificationEmail: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));

const fetchMock = vi.fn();
const replace = vi.fn();
const assign = vi.fn();

const PROFILE_ID = "0bbf3eae-6c01-4afd-a003-b6e481e68083";
const STUDENT_ID = "8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5";

function personalMe(
  user: Record<string, unknown> = {},
  me: Record<string, unknown> = {},
) {
  return {
    user: {
      userId: "person-1",
      email: "person@example.com",
      name: "Person",
      role: "PERSONAL",
      emailVerified: true,
      isActive: true,
      isBanned: false,
      personalProfileId: PROFILE_ID,
      studentProfileId: null,
      ...user,
    },
    personalProfile: {
      id: PROFILE_ID,
      cpf: "529.982.247-25",
      cref: "123456-G/SP",
      telefone: "(11) 99999-9999",
      especialidade: "Hipertrofia",
    },
    studentProfile: null,
    onboarding: { required: false, missingFields: [] },
    ...me,
  };
}

function studentMe(user: Record<string, unknown> = {}, me: Record<string, unknown> = {}) {
  return {
    user: {
      userId: "student-1",
      email: "student@example.com",
      name: "Student",
      role: "ALUNO",
      emailVerified: true,
      isActive: true,
      isBanned: false,
      personalProfileId: null,
      studentProfileId: STUDENT_ID,
      ...user,
    },
    personalProfile: null,
    studentProfile: {
      id: STUDENT_ID,
      personalProfileId: PROFILE_ID,
      status: "ACTIVE",
      telefone: null,
      birthDate: null,
    },
    onboarding: { required: false, missingFields: [] },
    ...me,
  };
}

const validInvite = {
  status: "valid" as const,
  personal: {
    name: "Coach Ana",
    initials: "CA",
    title: "Personal Trainer",
    city: "",
    students: 0,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  client.useSession.mockReturnValue({ isPending: false, data: null });
  client.signOut.mockResolvedValue({ data: {} });
  client.sendVerificationEmail.mockReset();
  client.sendVerificationEmail.mockResolvedValue({ data: { status: true } });
  window.sessionStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "window",
    new Proxy(window, {
      get: (target, property) =>
        property === "location"
          ? {
              assign,
              replace,
              reload: vi.fn(),
              pathname: "/acesso-pwa",
              search: "",
              hash: "",
            }
          : Reflect.get(target, property),
    }),
  );
  window.matchMedia = vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AccessPwaClient visual and entry points", () => {
  it("renders the App sign-in screen with the official Google PNG and no /acesso link", () => {
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);

    const heading = screen.getByRole("heading", { name: "Acesse sua conta" });
    expect(heading).toHaveAttribute("id", "auth-panel-heading");
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("ACESSE SUA")).toBeVisible();
    expect(screen.getByText("CONTA.")).toBeVisible();
    expect(
      screen.getByText("Entre para acompanhar treinos, alunos e evolução."),
    ).toBeVisible();

    const google = screen.getByRole("button", { name: "Continuar com Google" });
    expect(google).toBeVisible();
    const googleIcon = google.querySelector("img");
    expect(googleIcon).toHaveAttribute("src", "/brand/google-g.png");
    expect(googleIcon).toHaveAttribute("width", "32");

    expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=personal",
    );
    expect(screen.getByRole("button", { name: /Recebeu um convite/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Criar conta" })).toBeVisible();
    const termos = screen.getByRole("link", { name: "Termos" });
    expect(termos).toHaveAttribute("href", "/termos");
    const privacidade = screen.getByRole("link", { name: "Privacidade" });
    expect(privacidade).toHaveAttribute("href", "/privacidade");
    // Termos/Privacidade correm na mesma linha de texto (sem spans/flex que quebrem a linha).
    const legal = termos.closest("p.acesso-pwa-legal");
    expect(legal).not.toBeNull();
    expect(legal).toHaveTextContent(
      "Ao continuar, você concorda com os Termos e a Privacidade.",
    );
    expect(legal?.querySelectorAll("a")).toHaveLength(2);

    // Nenhum fluxo do PWA manda para o /acesso desktop.
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href") ?? "").not.toMatch(/^\/acesso(\?|$)/);
    }
  });

  it("uses perfil=aluno/role=aluno in the student login and recovery link", () => {
    render(<AccessPwaClient initialRole="aluno" invite={{ status: "missing" }} />);
    expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=aluno",
    );
  });

  it("offers the install CTA when /acesso-pwa is opened in a mobile browser", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    });
    Object.defineProperty(window.navigator, "platform", {
      configurable: true,
      value: "",
    });
    Object.defineProperty(window.navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: false,
    });

    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);
    expect(await screen.findByRole("button", { name: "Instalar app" })).toHaveClass(
      "auth-install-trigger",
      "dark",
    );
  });

  it("toggles password visibility and validates the login fields locally", () => {
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);
    const password = screen.getByLabelText("Senha");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(password).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar senha" }));
    expect(password).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByText("E-mail inválido")).toBeVisible();
    expect(screen.getByText("Informe sua senha")).toBeVisible();
    expect(client.signIn.email).not.toHaveBeenCalled();
  });
});

describe("AccessPwaClient login and account flows", () => {
  it("signs in with email and navigates to the role destination", async () => {
    client.signIn.email.mockResolvedValue({ data: { user: { id: "person-1" } } });
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me" ? Response.json(personalMe()) : Response.json({}),
    );
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/personal"));
    expect(client.signIn.email).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "Password1",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
  });

  it("shows the confirm-email card and resends verification after an unverified login", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "EMAIL_NOT_VERIFIED", message: "raw secret" },
    });
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "person@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("Confirme seu e-mail")).toBeVisible();
    expect(client.sendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
    await waitFor(() => expect(client.sendVerificationEmail).toHaveBeenCalledTimes(2));
    expect(client.sendVerificationEmail).toHaveBeenLastCalledWith({
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    expect(
      await screen.findByText("Solicitação recebida. Verifique sua caixa de entrada."),
    ).toBeVisible();
  });

  it("creates a Personal account in 3 steps inside /acesso-pwa and never opens /acesso", async () => {
    client.signUp.email.mockResolvedValue({ data: { user: { id: "person-1" } } });
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);

    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(screen.getByRole("heading", { name: "Crie sua conta" })).toBeVisible();
    expect(screen.getByText("Etapa 1 de 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar conta com Google" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Informe seu nome.")).toBeVisible();
    expect(screen.getByText("Informe seu sobrenome.")).toBeVisible();
    expect(screen.getByText("Informe um e-mail válido.")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Marcos" } });
    fireEvent.change(screen.getByLabelText("Sobrenome"), {
      target: { value: "Pereira" },
    });
    fireEvent.change(screen.getByLabelText("Email profissional"), {
      target: { value: "person@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(
      screen.getByText(
        "Dados profissionais serão solicitados no onboarding, após confirmar sua conta.",
      ),
    ).toBeVisible();
    expect(screen.getByText("Etapa 2 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByText("Etapa 3 de 3")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "Password1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() =>
      expect(client.signUp.email).toHaveBeenCalledWith({
        email: "person@example.com",
        name: "Marcos Pereira",
        password: "Password1",
        callbackURL: "/acesso?perfil=personal&emailVerificado=1",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Confirme seu e-mail" }),
    ).toBeVisible();
    expect(assign).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("starts the Google signup flow when login lands with signup_disabled", async () => {
    client.signIn.social.mockResolvedValue({
      data: { url: "https://accounts.google.com" },
    });
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        oauthError="signup_disabled"
        oauthFlow="login"
      />,
    );

    expect(screen.getByRole("heading", { name: "Crie sua conta" })).toBeVisible();
    await waitFor(() =>
      expect(client.signIn.social).toHaveBeenCalledWith({
        provider: "google",
        callbackURL: "/acesso?perfil=personal",
        errorCallbackURL: "/acesso?perfil=personal&oauthFluxo=signup",
        requestSignUp: true,
        additionalData: { nodusSignupIntent: "personal" },
      }),
    );
    expect(await screen.findByText("Redirecionando para o Google.")).toBeVisible();
  });

  it("starts on the Personal signup screen with oauthFluxo=signup", () => {
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        oauthFlow="signup"
      />,
    );
    expect(screen.getByRole("heading", { name: "Crie sua conta" })).toBeVisible();
    expect(screen.getByText("Etapa 1 de 3")).toBeInTheDocument();
  });

  it("keeps the fixed permission copy when erro=acesso-negado arrives without a session", () => {
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        accountError="acesso-negado"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Você não tem permissão para acessar esta área.",
    );
  });

  it("completes a verified-email callback into the role destination", async () => {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: "person-1", email: "person@example.com" } },
    });
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me" ? Response.json(personalMe()) : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        emailVerifiedCallback
      />,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/personal"));
  });

  it("sends a logged-in Personal with pending onboarding to /onboarding", async () => {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: "person-1", email: "person@example.com" } },
    });
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(
            personalMe(
              {},
              {
                onboarding: { required: true, missingFields: ["cpf"] },
                personalProfile: null,
              },
            ),
          )
        : Response.json({}),
    );
    render(<AccessPwaClient initialRole="personal" invite={{ status: "missing" }} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
  });
});

describe("AccessPwaClient invite flow", () => {
  it("validates an invite code by navigating to the /acesso-pwa token URL", () => {
    render(<AccessPwaClient initialRole="aluno" invite={{ status: "missing" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Recebeu um convite\?/ }));
    expect(screen.getByRole("heading", { name: "Você foi convidado" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Validar convite" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Código do convite"), {
      target: { value: "Code_1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Validar convite" }));
    expect(assign).toHaveBeenCalledWith("/acesso-pwa?perfil=aluno&token=Code_1");
  });

  it("shows the invite error when the token in the URL is expired or invalid", () => {
    render(
      <AccessPwaClient
        initialRole="aluno"
        invite={{ status: "expired" }}
        token="Old_1"
      />,
    );
    expect(screen.getByRole("heading", { name: "Você foi convidado" })).toBeVisible();
    expect(screen.getByText("Não foi possível validar o convite.")).toBeVisible();
    expect(
      screen.getByText(
        "Este link não está mais ativo. Peça um novo convite ao seu personal.",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Código do convite")).toHaveValue("Old_1");
  });

  it("creates an invited student account inside /acesso-pwa without opening /acesso", async () => {
    fetchMock.mockResolvedValue(Response.json({}));
    client.signUp.email.mockResolvedValue({ data: { user: { id: "student-1" } } });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);

    expect(screen.getByRole("heading", { name: "Você foi convidado" })).toBeVisible();
    expect(screen.getByText("Convite confirmado")).toBeVisible();
    expect(screen.getByText("Coach Ana convidou você para treinar.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Criar conta com Google" })).toBeVisible();

    fireEvent.change(screen.getByLabelText("Nome completo"), {
      target: { value: "Ana Costa" },
    });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "ana@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "Password1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta de aluno" }));

    await waitFor(() =>
      expect(client.signUp.email).toHaveBeenCalledWith(
        {
          email: "ana@example.com",
          name: "Ana Costa",
          password: "Password1",
          callbackURL: "/acesso?perfil=aluno&token=Abc_123&emailVerificado=1",
        },
        { headers: { "x-nodus-invite-token": "Abc_123" } },
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "Confirme seu e-mail" }),
    ).toBeVisible();
    expect(assign).not.toHaveBeenCalled();
  });

  it("lets an existing invited student sign in and accepts the invite", async () => {
    client.signIn.email.mockResolvedValue({ data: { user: { id: "student-1" } } });
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/backend/me") return Response.json(studentMe());
      if (url === "/api/registration-invites/accept")
        return Response.json({ accepted: true });
      return Response.json({});
    });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);

    fireEvent.click(screen.getByRole("button", { name: "Já tenho conta" }));
    expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=aluno",
    );
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "student@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "Password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/student"));
    expect(client.signIn.email).toHaveBeenCalledWith({
      email: "student@example.com",
      password: "Password1",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123&emailVerificado=1",
    });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/backend/me",
      "/api/registration-invites/accept",
    ]);
  });

  it("creates an invited student with Google after preparing the invite", async () => {
    fetchMock.mockResolvedValue(Response.json({}));
    client.signIn.social.mockResolvedValue({
      data: { url: "https://accounts.google.com" },
    });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta com Google" }));
    await waitFor(() =>
      expect(client.signIn.social).toHaveBeenCalledWith({
        provider: "google",
        callbackURL: "/acesso?perfil=aluno&token=Abc_123",
        errorCallbackURL: "/acesso?perfil=aluno&token=Abc_123&oauthFluxo=signup",
        requestSignUp: true,
        additionalData: { nodusSignupIntent: "student", nodusInviteToken: "Abc_123" },
      }),
    );
  });
});

describe("AccessPwaClient account states (5)", () => {
  function withSession(userId: string) {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: userId, email: "user@example.com" } },
    });
  }

  it("shows the blocked account state and returns to /acesso-pwa on sign out", async () => {
    withSession("person-1");
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(personalMe({ isBanned: true }, { personalProfile: null }))
        : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Esta conta está bloqueada." }),
    ).toBeVisible();
    expect(screen.getByText("BLOQUEADA.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Voltar para o login" }));
    await waitFor(() => expect(client.signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso-pwa");
  });

  it("shows the disabled account state", async () => {
    withSession("person-1");
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(personalMe({ isActive: false }, { personalProfile: null }))
        : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Esta conta está desativada." }),
    ).toBeVisible();
    expect(screen.getByText("DESATIVADA.")).toBeVisible();
  });

  it("shows the unverified-email state and resends the verification email", async () => {
    withSession("person-1");
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(personalMe({ emailVerified: false }))
        : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        verificationPending
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Confirme seu e-mail" }),
    ).toBeVisible();
    expect(screen.getByText(/person@example\.com/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Reenviar e-mail" }));
    await waitFor(() =>
      expect(client.sendVerificationEmail).toHaveBeenCalledWith({
        email: "person@example.com",
        callbackURL: "/acesso?perfil=personal&emailVerificado=1",
      }),
    );
    expect(
      await screen.findByText("Solicitação recebida. Verifique sua caixa de entrada."),
    ).toBeVisible();
  });

  it("shows the incomplete Personal signup state and opens /onboarding", async () => {
    withSession("person-1");
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(
            personalMe(
              {},
              {
                onboarding: { required: true, missingFields: ["cpf", "cref"] },
                personalProfile: null,
              },
            ),
          )
        : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Falta completar seu cadastro" }),
    ).toBeVisible();
    expect(screen.getByText("Campos que faltam: CPF, CREF.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Completar cadastro" }));
    expect(assign).toHaveBeenCalledWith("/onboarding");
  });

  it("rechecks the incomplete signup and navigates when it is complete", async () => {
    withSession("person-1");
    let calls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url !== "/api/backend/me") return Response.json({});
      calls += 1;
      if (calls === 1)
        return Response.json(
          personalMe(
            {},
            {
              onboarding: { required: true, missingFields: ["cpf"] },
              personalProfile: null,
            },
          ),
        );
      return Response.json(personalMe());
    });
    render(
      <AccessPwaClient
        initialRole="personal"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Falta completar seu cadastro" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Já completei" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/personal"));
    expect(calls).toBe(2);
  });

  it("accepts the invite for a brand-new student with a token and navigates to /student", async () => {
    client.useSession.mockReturnValue({
      isPending: false,
      data: { user: { id: "student-1", email: "student@example.com" } },
    });
    const calls: { url: string; init?: RequestInit }[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url === "/api/backend/me")
        return Response.json(
          studentMe(
            { personalProfileId: null, studentProfileId: null },
            {
              studentProfile: null,
              onboarding: { required: true, missingFields: [] },
            },
          ),
        );
      if (url === "/api/registration-invites/accept")
        return Response.json({ accepted: true });
      return Response.json({});
    });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/student"));
    expect(client.signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Falta aceitar o convite" })).toBeNull();
    const accept = calls.find((call) => call.url === "/api/registration-invites/accept");
    expect(accept).toBeDefined();
    expect(accept?.init?.method).toBe("POST");
    expect(JSON.parse(String(accept?.init?.body))).toEqual({ token: "Abc_123" });
  });

  it("shows the pending invite screen without a token and never calls the invite acceptance", async () => {
    withSession("student-1");
    const urls: string[] = [];
    fetchMock.mockImplementation(async (url: string) => {
      urls.push(url);
      if (url === "/api/backend/me")
        return Response.json(
          studentMe(
            { personalProfileId: null, studentProfileId: null },
            {
              studentProfile: null,
              onboarding: { required: true, missingFields: [] },
            },
          ),
        );
      return Response.json({});
    });
    render(
      <AccessPwaClient
        initialRole="aluno"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );

    expect(
      await screen.findByRole("heading", { name: "Falta aceitar o convite" }),
    ).toBeVisible();
    expect(urls).toEqual(["/api/backend/me"]);
    expect(urls).not.toContain("/api/registration-invites/accept");
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the acceptance error with retry and sign-out options and does not navigate", async () => {
    withSession("student-1");
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/backend/me")
        return Response.json(
          studentMe(
            { personalProfileId: null, studentProfileId: null },
            {
              studentProfile: null,
              onboarding: { required: true, missingFields: [] },
            },
          ),
        );
      if (url === "/api/registration-invites/accept")
        return Response.json(
          { code: "INVITE_INVALID", detail: "Convite inválido ou expirado." },
          { status: 400 },
        );
      return Response.json({});
    });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Convite inválido ou expirado.");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Sair e entrar com outra conta" }),
    ).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    expect(client.signOut).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "banned",
      me: studentMe(
        {
          isBanned: true,
          personalProfileId: null,
          studentProfileId: null,
        },
        {
          studentProfile: null,
          onboarding: { required: true, missingFields: [] },
        },
      ),
      heading: "Esta conta está bloqueada.",
    },
    {
      label: "inactive",
      me: studentMe(
        {
          isActive: false,
          personalProfileId: null,
          studentProfileId: null,
        },
        {
          studentProfile: null,
          onboarding: { required: true, missingFields: [] },
        },
      ),
      heading: "Esta conta está desativada.",
    },
    {
      label: "email-unverified",
      me: studentMe(
        {
          emailVerified: false,
          personalProfileId: null,
          studentProfileId: null,
        },
        {
          studentProfile: null,
          onboarding: { required: true, missingFields: [] },
        },
      ),
      heading: "Confirme seu e-mail",
    },
  ])("does not call the invite acceptance for a $label student even with a token", async ({
    me,
    heading,
  }) => {
    withSession("student-1");
    const urls: string[] = [];
    fetchMock.mockImplementation(async (url: string) => {
      urls.push(url);
      if (url === "/api/backend/me") return Response.json(me);
      return Response.json({});
    });
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Abc_123" />);

    expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
    expect(urls).toEqual(["/api/backend/me"]);
    expect(urls).not.toContain("/api/registration-invites/accept");
    expect(replace).not.toHaveBeenCalled();
  });

  it("offers sign out and another account when session confirmation fails", async () => {
    withSession("student-1");
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    render(<AccessPwaClient initialRole="aluno" invite={{ status: "missing" }} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível confirmar seu acesso. Tente novamente.",
    );
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Sair e entrar com outra conta" }),
    );
    await waitFor(() => expect(client.signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso-pwa");
  });

  it("keeps the screen and offers a retry when sign out returns an error", async () => {
    withSession("student-1");
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    client.signOut.mockResolvedValueOnce({ error: { message: "logout failed" } });
    render(<AccessPwaClient initialRole="aluno" invite={{ status: "missing" }} />);

    await screen.findByText("Não foi possível confirmar seu acesso. Tente novamente.");
    fireEvent.click(
      screen.getByRole("button", { name: "Sair e entrar com outra conta" }),
    );
    await waitFor(() => expect(client.signOut).toHaveBeenCalledOnce());
    const signOutMessage = await screen.findByText(
      "Não foi possível sair. Tente novamente.",
    );
    expect(signOutMessage.closest('[role="alert"]')).not.toBeNull();
    expect(replace).not.toHaveBeenCalled();

    const retry = screen.getByRole("button", { name: "Tentar sair novamente" });
    expect(retry).toBeEnabled();
    client.signOut.mockResolvedValueOnce({ data: {} });
    fireEvent.click(retry);
    await waitFor(() => expect(client.signOut).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/acesso-pwa"));
  });

  it("reaches the token acceptance path after entering a code from the pending screen", async () => {
    withSession("student-1");
    const pendingMe = studentMe(
      { personalProfileId: null, studentProfileId: null },
      {
        studentProfile: null,
        onboarding: { required: true, missingFields: [] },
      },
    );
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/backend/me") return Response.json(pendingMe);
      if (url === "/api/registration-invites/accept")
        return Response.json({ accepted: true });
      return Response.json({});
    });
    const first = render(
      <AccessPwaClient
        initialRole="aluno"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Falta aceitar o convite" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Informar código do convite" }));
    fireEvent.change(screen.getByLabelText("Código do convite"), {
      target: { value: "Code_2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Validar convite" }));
    expect(assign).toHaveBeenCalledWith("/acesso-pwa?perfil=aluno&token=Code_2");
    expect(
      fetchMock.mock.calls.filter(
        (call) => call[0] === "/api/registration-invites/accept",
      ),
    ).toHaveLength(0);

    first.unmount();
    render(<AccessPwaClient initialRole="aluno" invite={validInvite} token="Code_2" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/student"));
    const accept = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/registration-invites/accept",
    );
    expect(accept).toBeDefined();
    expect(JSON.parse(String((accept?.[1] as RequestInit | undefined)?.body))).toEqual({
      token: "Code_2",
    });
  });

  it("shows the pending invite state and opens the invite code step", async () => {
    withSession("student-1");
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/backend/me"
        ? Response.json(
            studentMe(
              { personalProfileId: null, studentProfileId: null },
              {
                studentProfile: null,
                onboarding: { required: true, missingFields: [] },
              },
            ),
          )
        : Response.json({}),
    );
    render(
      <AccessPwaClient
        initialRole="aluno"
        invite={{ status: "missing" }}
        accountError="conta-indisponivel"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Falta aceitar o convite" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Informar código do convite" }));
    expect(screen.getByRole("heading", { name: "Você foi convidado" })).toBeVisible();
    expect(screen.getByLabelText("Código do convite")).toBeVisible();
  });
});
