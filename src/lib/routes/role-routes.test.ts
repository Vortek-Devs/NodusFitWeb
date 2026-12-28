import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const roleRouteFiles = [
  "src/app/(app)/personal/layout.tsx",
  "src/app/(app)/personal/page.tsx",
  "src/app/(app)/personal/dashboard/page.tsx",
  "src/app/(app)/personal/students/page.tsx",
  "src/app/(app)/personal/students/[studentId]/page.tsx",
  "src/app/(app)/personal/exercises/page.tsx",
  "src/app/(app)/personal/exercises/new/page.tsx",
  "src/app/(app)/personal/exercises/[exerciseId]/page.tsx",
  "src/app/(app)/personal/workouts/page.tsx",
  "src/app/(app)/personal/workouts/new/page.tsx",
  "src/app/(app)/personal/workouts/[planId]/page.tsx",
  "src/app/(app)/personal/profile/page.tsx",
  "src/app/(app)/student/page.tsx",
  "src/app/(app)/student/workout/page.tsx",
];

const legacyRoutePaths = [
  "src/app/(app)/layout.tsx",
  "src/app/(app)/inicio",
  "src/app/(app)/dashboard",
  "src/app/(app)/alunos",
  "src/app/(app)/exercicios",
  "src/app/(app)/treinos",
  "src/app/(app)/perfil",
  "src/app/aluno",
];

const publicRouteFiles = [
  "src/app/acesso/page.tsx",
  "src/app/acesso-pwa/page.tsx",
  "src/app/cadastro/page.tsx",
  "src/app/onboarding/page.tsx",
  "src/app/api/backend/[...path]/route.ts",
  "src/app/api/auth/[...all]/route.ts",
  "src/app/api/registration-invites/accept/route.ts",
  "src/app/api/registration-invites/prepare/route.ts",
];

describe("role route structure", () => {
  it.each(roleRouteFiles)("provides canonical role route %s", (path) => {
    expect(existsSync(path)).toBe(true);
  });

  it.each(legacyRoutePaths)("removes legacy route path %s", (path) => {
    expect(existsSync(path)).toBe(false);
  });

  it.each(publicRouteFiles)("keeps public/API route %s in place", (path) => {
    expect(existsSync(path)).toBe(true);
  });
});
