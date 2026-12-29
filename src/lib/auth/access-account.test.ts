import { describe, expect, it } from "vitest";
import type { MeResponse } from "@/lib/contracts/nodus-api";
import { getAccessAccountState, getMissingFieldLabels } from "./access-account";

const PROFILE_ID = "0bbf3eae-6c01-4afd-a003-b6e481e68083";
const STUDENT_ID = "8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5";

function me(
  overrides: Partial<MeResponse> = {},
  user: Partial<MeResponse["user"]> = {},
): MeResponse {
  return {
    user: {
      userId: "user-1",
      email: "user@example.com",
      name: "User",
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
    ...overrides,
  } as MeResponse;
}

describe("getAccessAccountState", () => {
  it("prioritizes banned and inactive over every other state", () => {
    expect(
      getAccessAccountState(
        me(
          { onboarding: { required: true, missingFields: ["cpf"] } },
          { isBanned: true, isActive: false, emailVerified: false },
        ),
      ),
    ).toEqual({ kind: "banned" });
    expect(
      getAccessAccountState(
        me(
          { onboarding: { required: true, missingFields: ["cpf"] } },
          { isActive: false },
        ),
      ),
    ).toEqual({ kind: "inactive" });
  });

  it("reports email-unverified with the email and role", () => {
    expect(
      getAccessAccountState(me({}, { emailVerified: false, role: "ALUNO" })),
    ).toEqual({ kind: "email-unverified", email: "user@example.com", role: "aluno" });
    expect(getAccessAccountState(me({}, { emailVerified: false }))).toEqual({
      kind: "email-unverified",
      email: "user@example.com",
      role: "personal",
    });
  });

  it("reports personal onboarding/incomplete and ready", () => {
    expect(
      getAccessAccountState(
        me({
          onboarding: { required: true, missingFields: ["cpf", "cref", "telefone"] },
        }),
      ),
    ).toEqual({
      kind: "personal-incomplete",
      missingFields: ["CPF", "CREF", "Telefone"],
    });
    expect(getAccessAccountState(me({ personalProfile: null }))).toEqual({
      kind: "personal-incomplete",
      missingFields: [],
    });
    expect(getAccessAccountState(me())).toEqual({
      kind: "ready",
      destination: "/personal",
    });
  });

  it("reports student invite pending until the student is actively linked", () => {
    expect(
      getAccessAccountState(
        me(
          { personalProfile: null, onboarding: { required: true, missingFields: [] } },
          { role: "ALUNO", personalProfileId: null },
        ),
      ),
    ).toEqual({ kind: "student-invite-pending" });
    expect(
      getAccessAccountState(
        me(
          { personalProfile: null },
          { role: "ALUNO", personalProfileId: null, studentProfileId: STUDENT_ID },
        ),
      ),
    ).toEqual({ kind: "student-invite-pending" });
    expect(
      getAccessAccountState(
        me(
          {
            personalProfile: null,
            studentProfile: {
              id: STUDENT_ID,
              personalProfileId: PROFILE_ID,
              status: "INACTIVE",
              telefone: null,
              birthDate: null,
            },
          },
          { role: "ALUNO", personalProfileId: null, studentProfileId: STUDENT_ID },
        ),
      ),
    ).toEqual({ kind: "student-invite-pending" });
    expect(
      getAccessAccountState(
        me(
          {
            personalProfile: null,
            studentProfile: {
              id: STUDENT_ID,
              personalProfileId: PROFILE_ID,
              status: "ACTIVE",
              telefone: null,
              birthDate: null,
            },
          },
          { role: "ALUNO", personalProfileId: null, studentProfileId: STUDENT_ID },
        ),
      ),
    ).toEqual({ kind: "ready", destination: "/student" });
  });

  it("treats unknown roles as unavailable and dedupes missing field labels", () => {
    expect(getAccessAccountState(me({}, { role: "ADMIN" as never }))).toEqual({
      kind: "unavailable",
    });
    expect(getMissingFieldLabels(["cpf", "cpf", "desconhecido", "cref"])).toEqual([
      "CPF",
      "CREF",
    ]);
  });
});
