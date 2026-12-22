// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PersonalAppLayout from "./layout";

const requirePersonalAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/personal-access", () => ({ requirePersonalAccess }));
vi.mock("@/components/app/personal-app-shell", () => ({
  PersonalAppShell: ({
    children,
    identity,
    todayLabel,
  }: {
    children: ReactNode;
    identity: { name: string; email: string };
    todayLabel?: string;
  }) => (
    <div
      data-email={identity.email}
      data-name={identity.name}
      data-testid="personal-shell"
      data-today={todayLabel}
    >
      {children}
    </div>
  ),
}));
vi.mock("@/components/providers/query-provider", () => ({
  QueryProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const identity = {
  userId: "personal-user",
  name: "Personal Nodus",
  email: "personal@example.test",
  role: "PERSONAL" as const,
  personalProfileId: "canonical-profile",
};

describe("PersonalAppLayout", () => {
  beforeEach(() => {
    requirePersonalAccess.mockReset();
  });

  it("guards every personal route with requirePersonalAccess and wraps it in the shell", async () => {
    requirePersonalAccess.mockResolvedValue(identity);
    render(
      await PersonalAppLayout({
        children: <p>Conteúdo protegido do personal</p>,
      }),
    );

    expect(requirePersonalAccess).toHaveBeenCalledOnce();
    const shell = screen.getByTestId("personal-shell");
    expect(shell).toHaveAttribute("data-name", identity.name);
    expect(shell).toHaveAttribute("data-email", identity.email);
    expect(shell.getAttribute("data-today")).toBeTruthy();
    expect(screen.getByText("Conteúdo protegido do personal")).toBeVisible();
  });
});
