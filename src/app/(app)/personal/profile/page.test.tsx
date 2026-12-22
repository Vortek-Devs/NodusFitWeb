// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProfilePage from "./page";

const { requirePersonalAccess, editClient } = vi.hoisted(() => ({
  requirePersonalAccess: vi.fn(),
  editClient: vi.fn(),
}));
vi.mock("@/lib/auth/personal-access", () => ({ requirePersonalAccess }));
vi.mock("@/components/profile/personal-profile-edit-client", () => ({
  PersonalProfileEditClient: (props: {
    expectedUserId: string;
    expectedProfileId: string;
  }) => {
    editClient(props);
    return (
      <p data-testid="personal-profile-edit-client">Editor de dados profissionais</p>
    );
  },
}));

const identity = {
  userId: "canonical-user",
  name: "Personal Nodus",
  email: "personal@example.test",
  role: "PERSONAL" as const,
  personalProfileId: "canonical-profile",
};

describe("ProfilePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the authenticated identity and mounts the editable professional profile", async () => {
    requirePersonalAccess.mockResolvedValue(identity);
    render(await ProfilePage());

    expect(screen.getByRole("heading", { name: "Meu perfil" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: identity.name })).toBeInTheDocument();
    expect(screen.getByText(identity.email)).toBeInTheDocument();
    expect(screen.getByText("Personal")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(
      screen.queryByText("Este perfil é somente leitura por enquanto."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Dados profissionais" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("personal-profile-edit-client")).toBeInTheDocument();
    expect(editClient).toHaveBeenCalledExactlyOnceWith({
      expectedUserId: identity.userId,
      expectedProfileId: identity.personalProfileId,
    });
    const backLink = screen.getByRole("link", { name: "Voltar para o início" });
    expect(backLink).toHaveAttribute("href", "/personal");
    expect(backLink).toHaveClass("focus-visible:outline-2");
  });

  it("keeps long names and emails inside the identity card without overflowing", async () => {
    const longIdentity = {
      ...identity,
      name: "Maria Fernanda de Albuquerque Santos",
      email: "maria.fernanda.albuquerque.santos@personal.exemplo.com.br",
    };
    requirePersonalAccess.mockResolvedValue(longIdentity);
    render(await ProfilePage());

    const name = screen.getByRole("heading", { name: longIdentity.name });
    expect(name).toHaveClass("truncate");
    expect(name).toHaveAttribute("title", longIdentity.name);
    expect(name.parentElement).toHaveClass("min-w-0");
    expect(name.parentElement?.parentElement).toHaveClass("min-w-0");
    const email = screen.getByText(longIdentity.email);
    expect(email).toHaveClass("break-all");
    expect(screen.getByText("MF")).toBeInTheDocument();
    expect(editClient).toHaveBeenCalledExactlyOnceWith({
      expectedUserId: longIdentity.userId,
      expectedProfileId: longIdentity.personalProfileId,
    });
  });
});
