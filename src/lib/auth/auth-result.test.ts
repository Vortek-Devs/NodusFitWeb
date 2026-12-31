import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeVerifiedStudentInvite,
  personalEmailLogin,
  personalEmailRegister,
  personalGoogleLogin,
  personalGoogleStart,
  prepareInvite,
  requestVerificationEmail,
  resolveAuthenticatedAccess,
  studentGoogleLogin,
  studentGoogleRegister,
  studentLogin,
  studentRegister,
} from "./access-actions";
import { INVITE_HEADER_NAME } from "./invite-context";

const client = vi.hoisted(() => ({
  signIn: { email: vi.fn(), social: vi.fn() },
  signUp: { email: vi.fn() },
  sendVerificationEmail: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));
const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
describe("email actions", () => {
  it("retries authenticated acceptance when public preparation reports an already-used invite", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/registration-invites/prepare"
        ? Response.json(
            { code: "INVITE_USED", detail: "Convite já usado." },
            { status: 410 },
          )
        : Response.json({ accepted: true }),
    );

    await expect(completeVerifiedStudentInvite("Abc_123")).resolves.toEqual({
      status: "accepted",
      redirectTo: "/student",
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/registration-invites/accept",
    ]);
  });
  it("accepts a valid invite after email login before redirecting", async () => {
    client.signIn.email.mockResolvedValue({ data: { user: { id: "student-1" } } });
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          user: {
            userId: "student-1",
            email: "student@example.com",
            name: "Student",
            role: "ALUNO",
            emailVerified: true,
            isActive: true,
            isBanned: false,
            personalProfileId: null,
            studentProfileId: "40000000-0000-4000-8000-000000000002",
          },
          personalProfile: null,
          studentProfile: {
            id: "40000000-0000-4000-8000-000000000002",
            personalProfileId: "40000000-0000-4000-8000-000000000003",
            status: "ACTIVE",
            telefone: null,
            birthDate: null,
          },
          onboarding: { required: false, missingFields: [] },
        }),
      )
      .mockResolvedValueOnce(Response.json({ accepted: true }));

    await expect(
      studentLogin("student@example.com", "Password1", "Abc_123-xyz"),
    ).resolves.toMatchObject({ status: "authenticated", redirectTo: "/student" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/backend/me",
      "/api/registration-invites/accept",
    ]);
  });
  it("does not redirect after email login when invite acceptance fails", async () => {
    client.signIn.email.mockResolvedValue({ data: { user: { id: "student-1" } } });
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          user: {
            userId: "student-1",
            email: "student@example.com",
            name: "Student",
            role: "ALUNO",
            emailVerified: true,
            isActive: true,
            isBanned: false,
            personalProfileId: null,
            studentProfileId: "40000000-0000-4000-8000-000000000002",
          },
          personalProfile: null,
          studentProfile: {
            id: "40000000-0000-4000-8000-000000000002",
            personalProfileId: "40000000-0000-4000-8000-000000000003",
            status: "ACTIVE",
            telefone: null,
            birthDate: null,
          },
          onboarding: { required: false, missingFields: [] },
        }),
      )
      .mockResolvedValueOnce(Response.json({ code: "INVITE_INVALID" }, { status: 410 }));

    await expect(
      studentLogin("student@example.com", "Password1", "Abc_123-xyz"),
    ).resolves.toMatchObject({ status: "error", code: "INVITE_INVALID" });
  });
  it("cancels a stale identity before starting authenticated acceptance", async () => {
    await expect(completeVerifiedStudentInvite("Abc_123", () => false)).resolves.toEqual({
      status: "cancelled",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("maps verification code, sends the verification once with the client callback and hides provider copy", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "EMAIL_NOT_VERIFIED", message: "secret" },
    });
    client.sendVerificationEmail.mockResolvedValue({ data: { status: true } });
    expect(await personalEmailLogin("person@example.com", "password")).toMatchObject({
      status: "verification-required",
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    expect(client.sendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("keeps verification-required with manual resend available when the automatic resend fails", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "EMAIL_NOT_VERIFIED", message: "secret" },
    });
    client.sendVerificationEmail.mockRejectedValue(new Error("provider down"));
    await expect(
      personalEmailLogin("person@example.com", "password"),
    ).resolves.toMatchObject({
      status: "verification-required",
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    expect(client.sendVerificationEmail).toHaveBeenCalledTimes(1);
  });
  it("sends student verification once with the invite callback and does not accept before verification", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "EMAIL_NOT_VERIFIED" },
    });
    client.sendVerificationEmail.mockResolvedValue({ data: { status: true } });
    await expect(
      studentLogin("student@example.com", "Password1", "Abc_123-xyz"),
    ).resolves.toMatchObject({
      status: "verification-required",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
    });
    expect(client.sendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "student@example.com",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not send verification on successful login", async () => {
    client.signIn.email.mockResolvedValue({ data: { user: { id: "student-1" } } });
    fetchMock.mockResolvedValueOnce(
      Response.json({
        user: {
          userId: "student-1",
          email: "student@example.com",
          name: "Student",
          role: "ALUNO",
          emailVerified: true,
          isActive: true,
          isBanned: false,
          personalProfileId: null,
          studentProfileId: "40000000-0000-4000-8000-000000000002",
        },
        personalProfile: null,
        studentProfile: {
          id: "40000000-0000-4000-8000-000000000002",
          personalProfileId: "40000000-0000-4000-8000-000000000003",
          status: "ACTIVE",
          telefone: null,
          birthDate: null,
        },
        onboarding: { required: false, missingFields: [] },
      }),
    );
    await expect(
      personalEmailLogin("person@example.com", "password"),
    ).resolves.toMatchObject({
      status: "authenticated",
    });
    expect(client.sendVerificationEmail).not.toHaveBeenCalled();
  });
  it("sanitizes other provider errors", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "FAILED", message: "secret" },
    });
    const result = await personalEmailLogin("person@example.com", "password");
    expect(client.sendVerificationEmail).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "error", code: "FAILED" });
    expect(result.message).not.toContain("secret");
  });
  it("personal signup waits for verification without canonical fetch", async () => {
    client.signUp.email.mockResolvedValue({
      data: { user: { id: "u", email: "person@example.com", name: "Person" } },
    });
    expect(
      await personalEmailRegister({
        firstName: "Person",
        lastName: "Test",
        email: "person@example.com",
        password: "Password1",
      }),
    ).toMatchObject({ status: "verification-required" });
    expect(client.signUp.email).toHaveBeenCalledWith({
      email: "person@example.com",
      name: "Person Test",
      password: "Password1",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
    expect(client.sendVerificationEmail).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("student signup prepares but never accepts before verification", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    client.signUp.email.mockResolvedValue({ data: { user: { id: "u" } } });
    expect(
      await studentRegister(
        { status: "valid" },
        "student@example.com",
        "Student",
        "Password1",
        "Abc_123-xyz",
      ),
    ).toMatchObject({
      status: "verification-required",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/registration-invites/prepare");
    expect(client.signUp.email).toHaveBeenCalledWith(
      {
        callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&emailVerificado=1",
        email: "student@example.com",
        name: "Student",
        password: "Password1",
      },
      { headers: { [INVITE_HEADER_NAME]: "Abc_123-xyz" } },
    );
    expect(client.sendVerificationEmail).not.toHaveBeenCalled();
  });
  it("resends using native BetterAuth", async () => {
    client.sendVerificationEmail.mockResolvedValue({ data: { status: true } });
    expect(
      await requestVerificationEmail(
        "person@example.com",
        "/acesso?perfil=personal&emailVerificado=1",
      ),
    ).toMatchObject({ status: "verification-required" });
    expect(client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "person@example.com",
      callbackURL: "/acesso?perfil=personal&emailVerificado=1",
    });
  });

  it("only requests Google signup from explicit registration flows", async () => {
    client.signIn.social.mockResolvedValue({
      data: { url: "https://accounts.google.test" },
    });
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await personalGoogleLogin();
    await studentGoogleLogin("Abc_123-xyz");
    await personalGoogleStart();
    await expect(
      studentGoogleRegister({ status: "valid" }, "Abc_123-xyz"),
    ).resolves.toMatchObject({ status: "redirecting" });

    expect(client.signIn.social).toHaveBeenNthCalledWith(1, {
      provider: "google",
      callbackURL: "/acesso?perfil=personal",
      errorCallbackURL: "/acesso?perfil=personal&oauthFluxo=login",
      requestSignUp: false,
    });
    expect(client.signIn.social).toHaveBeenNthCalledWith(2, {
      provider: "google",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz",
      errorCallbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&oauthFluxo=login",
      requestSignUp: false,
    });
    expect(client.signIn.social).toHaveBeenNthCalledWith(3, {
      provider: "google",
      callbackURL: "/acesso?perfil=personal",
      errorCallbackURL: "/acesso?perfil=personal&oauthFluxo=signup",
      requestSignUp: true,
      additionalData: { nodusSignupIntent: "personal" },
    });
    expect(client.signIn.social).toHaveBeenNthCalledWith(4, {
      provider: "google",
      callbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz",
      errorCallbackURL: "/acesso?perfil=aluno&token=Abc_123-xyz&oauthFluxo=signup",
      requestSignUp: true,
      additionalData: {
        nodusSignupIntent: "student",
        nodusInviteToken: "Abc_123-xyz",
      },
    });
  });

  it("keeps a trusted error callback for Google login to return signup_disabled", async () => {
    client.signIn.social.mockResolvedValue({
      data: { url: "https://accounts.google.test" },
    });

    await studentGoogleLogin();

    expect(client.signIn.social).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: "/acesso?perfil=aluno",
      errorCallbackURL: "/acesso?perfil=aluno&oauthFluxo=login",
      requestSignUp: false,
    });
  });

  it("keeps the generic email failure and carries only the typed email", async () => {
    client.signIn.email.mockResolvedValue({
      error: { code: "INVALID_EMAIL_OR_PASSWORD", message: "User not found" },
    });

    const result = await personalEmailLogin(" person@example.com ", "wrong-password");

    expect(result).toMatchObject({
      status: "error",
      code: "INVALID_EMAIL_OR_PASSWORD",
      email: "person@example.com",
    });
    expect(result.status === "error" && result.message).not.toContain("User");
    expect(JSON.stringify(result)).not.toContain("wrong-password");
  });

  it("rejects a partial canonical me payload instead of authenticating it", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        user: {
          userId: "person-1",
          email: "person@example.com",
          name: "Person",
          role: "PERSONAL",
          emailVerified: true,
          isActive: true,
          isBanned: false,
          personalProfileId: null,
          studentProfileId: null,
        },
        personalProfile: 42,
        studentProfile: null,
        onboarding: { required: false, missingFields: [] },
      }),
    );

    await expect(resolveAuthenticatedAccess("person-1", "email")).resolves.toMatchObject({
      status: "error",
    });
  });
  it.each([
    "email",
    "google",
  ] as const)("sends a completed personal %s session to the protected home", async (method) => {
    fetchMock.mockResolvedValue(
      Response.json({
        user: {
          userId: "person-1",
          email: "person@example.com",
          name: "Person",
          role: "PERSONAL",
          emailVerified: true,
          isActive: true,
          isBanned: false,
          personalProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
          studentProfileId: null,
        },
        personalProfile: {
          id: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
          cpf: "123",
          cref: "456",
          telefone: "789",
          especialidade: null,
        },
        studentProfile: null,
        onboarding: { required: false, missingFields: [] },
      }),
    );

    await expect(resolveAuthenticatedAccess("person-1", method)).resolves.toMatchObject({
      status: "authenticated",
      redirectTo: "/personal",
      authMethod: method,
    });
  });

  function canonicalMe(overrides: Record<string, unknown> = {}) {
    return {
      user: {
        userId: "person-1",
        email: "person@example.com",
        name: "Person",
        role: "PERSONAL",
        emailVerified: true,
        isActive: true,
        isBanned: false,
        personalProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
        studentProfileId: null,
        ...overrides,
      },
      personalProfile: {
        id: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
        cpf: "123",
        cref: "456",
        telefone: "789",
        especialidade: null,
      },
      studentProfile: null,
      onboarding: { required: false, missingFields: [] },
    };
  }

  it("routes canonical student and pending personal to their own destinations", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        ...canonicalMe(),
        user: {
          ...canonicalMe().user,
          role: "ALUNO",
          personalProfileId: null,
          studentProfileId: "40000000-0000-4000-8000-000000000002",
        },
        personalProfile: null,
        studentProfile: {
          id: "40000000-0000-4000-8000-000000000002",
          personalProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
          status: "ACTIVE",
          telefone: null,
          birthDate: null,
        },
      }),
    );
    await expect(resolveAuthenticatedAccess("person-1", "email")).resolves.toMatchObject({
      status: "authenticated",
      redirectTo: "/student",
      user: { role: "aluno" },
    });

    fetchMock.mockResolvedValueOnce(
      Response.json({
        ...canonicalMe(),
        onboarding: { required: true, missingFields: ["cpf"] },
      }),
    );
    await expect(resolveAuthenticatedAccess("person-1", "google")).resolves.toMatchObject(
      {
        status: "authenticated",
        redirectTo: "/onboarding",
        authMethod: "google",
      },
    );
  });

  it.each([
    { emailVerified: false },
    { isActive: false },
    { isBanned: true },
    { role: "ADMIN" },
  ])("rejects inconsistent canonical identity %j", async (override) => {
    fetchMock.mockResolvedValue(Response.json(canonicalMe(override)));
    await expect(resolveAuthenticatedAccess("person-1", "email")).resolves.toMatchObject({
      status: "error",
    });
  });

  it("rejects a student whose canonical payload still requires onboarding", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        ...canonicalMe(),
        user: {
          ...canonicalMe().user,
          role: "ALUNO",
          personalProfileId: null,
          studentProfileId: "40000000-0000-4000-8000-000000000002",
        },
        personalProfile: null,
        onboarding: { required: true, missingFields: ["profile"] },
      }),
    );
    await expect(resolveAuthenticatedAccess("person-1", "email")).resolves.toMatchObject({
      status: "error",
    });
  });

  it("classifies invite preparation 5xx and network failures as unavailable", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ detail: "Convite expirado." }, { status: 503 }),
    );
    await expect(prepareInvite("Abc_123")).resolves.toMatchObject({
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
    });

    fetchMock.mockRejectedValueOnce(new Error("network down"));
    await expect(prepareInvite("Abc_123")).resolves.toMatchObject({
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses upstream invite detail for a retryable client-side rejection", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: "INVITE_EXPIRED", detail: "Convite expirado." },
        { status: 410 },
      ),
    );
    await expect(prepareInvite("Abc_123")).resolves.toEqual({
      status: "error",
      code: "INVITE_EXPIRED",
      message: "Convite expirado.",
    });
  });

  it("rejects malformed tokens before any invite preparation request", async () => {
    await expect(prepareInvite("a/b")).resolves.toMatchObject({
      status: "error",
      code: "INVITE_INVALID",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks signup with an unavailable invite without falling back to personal", async () => {
    await expect(
      studentRegister(
        { status: "unavailable" },
        "student@example.com",
        "Student",
        "Password1",
        "Abc_123-xyz",
      ),
    ).resolves.toMatchObject({
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
    });
    await expect(
      studentGoogleRegister({ status: "unavailable" }, "Abc_123-xyz"),
    ).resolves.toMatchObject({
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(client.signUp.email).not.toHaveBeenCalled();
    expect(client.signIn.social).not.toHaveBeenCalled();
  });

  it("reports unavailable acceptance without claiming the invite is invalid", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ detail: "Convite expirado." }, { status: 502 }),
    );
    await expect(completeVerifiedStudentInvite("Abc_123")).resolves.toMatchObject({
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
      message: "Serviço de convite indisponível. Tente novamente em instantes.",
    });
  });
});
