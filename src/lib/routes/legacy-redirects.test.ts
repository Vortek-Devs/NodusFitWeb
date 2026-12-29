import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { legacyRedirects } from "./legacy-redirects";

function resolveRedirect(pathname: string): string | null {
  for (const rule of legacyRedirects) {
    if (rule.source.endsWith("/:path*")) {
      const base = rule.source.slice(0, -"/:path*".length);
      if (pathname === base || pathname.startsWith(`${base}/`)) {
        const rest = pathname.slice(base.length);
        return `${rule.destination.replace("/:path*", "")}${rest}`;
      }
      continue;
    }
    if (pathname === rule.source) return rule.destination;
  }
  return null;
}

describe("legacy role route redirects", () => {
  it("is wired into the Next config", async () => {
    const configured = (await nextConfig.redirects?.()) ?? [];
    expect(configured).toEqual(legacyRedirects);
    expect(configured.length).toBeGreaterThan(0);
    for (const redirect of configured) {
      expect(redirect.permanent).toBe(true);
      expect(redirect.destination).not.toContain("?");
    }
  });

  it.each([
    ["/inicio", "/personal"],
    ["/dashboard", "/personal/dashboard"],
    ["/perfil", "/personal/profile"],
    ["/alunos", "/personal/students"],
    [
      "/alunos/8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5",
      "/personal/students/8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5",
    ],
    ["/alunos/abc/historico", "/personal/students/abc/historico"],
    ["/exercicios", "/personal/exercises"],
    ["/exercicios/novo", "/personal/exercises/new"],
    [
      "/exercicios/8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5",
      "/personal/exercises/8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5",
    ],
    ["/exercicios/abc/extra", "/personal/exercises/abc/extra"],
    ["/treinos", "/personal/workouts"],
    ["/treinos/novo", "/personal/workouts/new"],
    [
      "/treinos/00000000-0000-4000-8000-000000000001",
      "/personal/workouts/00000000-0000-4000-8000-000000000001",
    ],
    ["/treinos/abc/extra", "/personal/workouts/abc/extra"],
    ["/aluno", "/student"],
    ["/aluno/treino", "/student/workout"],
    ["/aluno/outro", "/student/outro"],
  ])("redirects %s to %s", (from, to) => {
    expect(resolveRedirect(from)).toBe(to);
  });

  it("matches specific routes before prefix wildcards", () => {
    const sources = legacyRedirects.map((redirect) => redirect.source);
    expect(sources.indexOf("/exercicios/novo")).toBeLessThan(
      sources.indexOf("/exercicios/:path*"),
    );
    expect(sources.indexOf("/treinos/novo")).toBeLessThan(
      sources.indexOf("/treinos/:path*"),
    );
    expect(sources.indexOf("/aluno/treino")).toBeLessThan(
      sources.indexOf("/aluno/:path*"),
    );
  });

  it.each([
    "/",
    "/personal",
    "/personal/students",
    "/student",
    "/acesso",
    "/acesso-pwa",
    "/cadastro",
    "/onboarding",
    "/api/backend/me",
    "/api/auth/session",
  ])("does not redirect public, API, or already-migrated path %s", (pathname) => {
    expect(resolveRedirect(pathname)).toBeNull();
  });
});
