// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PersonalAppShell } from "./personal-app-shell";

const { pathname, replace, signOut } = vi.hoisted(() => ({
  pathname: vi.fn(),
  replace: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: pathname,
  useRouter: () => ({ replace }),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut } }));
const identity = {
  userId: "canonical-user",
  name: "Personal canônico",
  email: "personal@example.test",
  role: "PERSONAL" as const,
  personalProfileId: "canonical-profile",
};
describe("PersonalAppShell", () => {
  afterEach(cleanup);
  beforeEach(() => {
    pathname.mockReturnValue("/personal/students");
    replace.mockReset();
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  it("shows the Sulco FitApp wordmark in the header", () => {
    pathname.mockReturnValue("/personal/dashboard");
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    const banner = screen.getByRole("banner");
    const wordmark = within(banner).getByText("Sulco FitApp");
    expect(wordmark.tagName).toBe("P");
    expect(
      within(banner).getByRole("heading", { name: "Dashboard" }),
    ).toBeInTheDocument();
  });

  it("renders the approved Sulco FitApp logo in the fixed header and a scrollable menu region", () => {
    pathname.mockReturnValue("/personal/dashboard");
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    const aside = screen.getByRole("complementary", {
      name: "Barra lateral de navegação",
    });
    expect(aside).toHaveClass(
      "fixed",
      "inset-y-0",
      "h-dvh",
      "w-64",
      "flex-col",
      "lg:flex",
    );
    expect(aside).not.toHaveClass("overflow-y-auto");
    expect(aside).not.toHaveClass("personal-sidebar-scroll");
    const brandLink = within(aside).getByRole("link", { name: "Sulco FitApp" });
    expect(brandLink).toHaveAttribute("href", "/personal");
    const logo = brandLink.querySelector('img[src="/brand/sulco-fitapp-logo.png"]');
    expect(logo).not.toBeNull();
    expect(logo).toHaveAttribute("alt", "");
    expect(logo).toHaveAttribute("width", "427");
    expect(logo).toHaveAttribute("height", "181");
    expect(within(aside).queryByText(/NODUS/i)).toBeNull();
    expect(within(aside).queryByText("FIT")).toBeNull();

    const menu = within(aside).getByRole("navigation", {
      name: "Navegação principal",
    });
    expect(menu).toHaveClass(
      "personal-sidebar-scroll",
      "min-h-0",
      "flex-1",
      "overflow-y-auto",
      "py-4",
      "pl-1.5",
      "pr-2",
    );
    expect(menu).not.toHaveClass("overflow-hidden");
    expect(menu).not.toContainElement(brandLink);

    const dividers = aside.querySelectorAll('[aria-hidden="true"].h-px');
    expect(dividers).toHaveLength(2);
    for (const divider of dividers) {
      expect(divider).toHaveAttribute("aria-hidden", "true");
      expect(divider).toHaveClass("h-px", "shrink-0", "bg-border");
    }

    const footer = aside.querySelector("footer");
    expect(footer).not.toBeNull();
    expect(footer).toHaveClass("shrink-0", "pt-4");
    expect(footer).not.toContainElement(menu);
    expect(within(footer as HTMLElement).getByText(identity.name)).toBeInTheDocument();
    expect(within(footer as HTMLElement).getByText(identity.email)).toHaveClass(
      "text-ink-secondary",
    );
    expect(footer).toContainElement(within(aside).getByText(identity.email));
  });

  it("keeps clear menu hover, active, keyboard focus states and non-colliding planned badges", () => {
    pathname.mockReturnValue("/personal/students");
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    const aside = screen.getByRole("complementary", {
      name: "Barra lateral de navegação",
    });
    const menu = within(aside).getByRole("navigation", {
      name: "Navegação principal",
    });
    for (const groupLabel of ["Principal", "Gestão", "Conta"]) {
      expect(within(menu).getByRole("heading", { name: groupLabel })).toBeInTheDocument();
    }

    const active = within(menu).getByRole("link", { name: "Alunos" });
    expect(active).toHaveAttribute("aria-current", "page");
    expect(active).toHaveClass(
      "min-h-11",
      "rounded-lg",
      "px-3",
      "font-semibold",
      "bg-hover",
      "text-ink-brand",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-2",
      "focus-visible:outline-focus-ring",
    );
    const normal = within(menu).getByRole("link", { name: "Início" });
    expect(normal).not.toHaveAttribute("aria-current");
    expect(normal).toHaveClass(
      "min-h-11",
      "rounded-lg",
      "px-3",
      "font-semibold",
      "text-ink-secondary",
      "hover:bg-hover",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-2",
      "focus-visible:outline-focus-ring",
    );

    const settings = within(menu).getByText("Configurações");
    expect(settings.closest("a")).toBeNull();
    const plannedRow = settings.parentElement;
    expect(plannedRow).toHaveClass(
      "flex",
      "min-w-0",
      "flex-1",
      "flex-wrap",
      "items-center",
      "gap-x-2",
      "gap-y-1",
    );
    expect(plannedRow).toHaveTextContent("Planejado");
    const badge = within(plannedRow as HTMLElement).getByText("Planejado");
    expect(badge).toHaveClass(
      "shrink-0",
      "rounded-full",
      "border",
      "border-border-muted",
      "uppercase",
    );
    expect(plannedRow?.parentElement?.querySelector("svg")).not.toBeNull();
  });

  it("preserves mobile navigation, sticky header and safe-area spacing", () => {
    pathname.mockReturnValue("/personal/students");
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    const aside = screen.getByRole("complementary", {
      name: "Barra lateral de navegação",
    });
    expect(aside).toHaveClass(
      "pb-[calc(1rem+env(safe-area-inset-bottom))]",
      "pt-[calc(1rem+env(safe-area-inset-top))]",
      "lg:flex",
    );

    const mainHeader = screen.getByRole("banner");
    expect(mainHeader).toHaveClass(
      "sticky",
      "top-0",
      "z-10",
      "pb-3",
      "pt-[calc(0.75rem+env(safe-area-inset-top))]",
    );
    expect(mainHeader).not.toHaveClass("py-3");
    const main = screen.getByRole("main");
    expect(main.parentElement).toHaveClass(
      "pb-[calc(var(--spacing-nav)+var(--spacing-safe-bottom))]",
      "lg:pb-0",
    );

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(mobileNav).toHaveClass(
      "fixed",
      "inset-x-0",
      "bottom-0",
      "pb-safe-bottom",
      "lg:hidden",
    );
    expect(within(mobileNav).getAllByRole("link")).toHaveLength(5);
    const activeMobile = within(mobileNav).getByRole("link", { name: "Alunos" });
    expect(activeMobile).toHaveAttribute("aria-current", "page");
    expect(activeMobile).toHaveClass("bg-hover", "text-ink-brand");
  });

  it("falls back to the Sulco FitApp title for routes without a specific heading", () => {
    pathname.mockReturnValue("/rota-sem-titulo");
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    const banner = screen.getByRole("banner");
    expect(
      within(banner).getByRole("heading", { name: "Sulco FitApp" }),
    ).toBeInTheDocument();
    expect(
      within(banner).getByText("Sulco FitApp", { selector: "p" }),
    ).toBeInTheDocument();
  });

  it.each([
    "/personal/students",
    "/personal/students/real-student",
  ])("marks only the real students destination active at %s", (path) => {
    pathname.mockReturnValue(path);
    render(
      <PersonalAppShell identity={identity}>
        <h1>Alunos vinculados</h1>
      </PersonalAppShell>,
    );
    expect(screen.getByRole("main")).toContainElement(
      screen.getByRole("heading", { name: "Alunos vinculados" }),
    );
    for (const nav of screen.getAllByRole("navigation")) {
      const studentsLink = within(nav).getByRole("link", { name: "Alunos" });
      const exercisesLink = within(nav).getByRole("link", { name: "Exercícios" });
      const dashboardLink = within(nav).getByRole("link", { name: "Dashboard" });
      expect(within(nav).getByRole("link", { name: "Início" })).not.toHaveAttribute(
        "aria-current",
      );
      expect(studentsLink).toHaveAttribute("href", "/personal/students");
      expect(studentsLink).toHaveAttribute("aria-current", "page");
      expect(exercisesLink).toHaveAttribute("href", "/personal/exercises");
      expect(exercisesLink).not.toHaveAttribute("aria-current");
      expect(dashboardLink).not.toHaveAttribute("aria-current");
      expect(within(nav).getAllByRole("link")).toHaveLength(5);
    }
    expect(within(screen.getByRole("banner")).getByText("Alunos")).toBeInTheDocument();
    expect(screen.getAllByText(identity.email)).toHaveLength(3);
    for (const email of screen.getAllByText(identity.email)) {
      expect(email).toHaveClass("text-ink-secondary");
    }
    expect(screen.getAllByText(identity.name).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" })).toHaveAttribute(
      "href",
      "#conteudo-personal",
    );
  });

  it.each([
    "/personal/exercises",
    "/personal/exercises/new",
    "/personal/exercises/8b4ce7b0-4f28-4fa4-a3d2-a08d03dd80a5",
  ])("marks only the exercises destination active at %s", (path) => {
    pathname.mockReturnValue(path);
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    for (const nav of screen.getAllByRole("navigation")) {
      const studentsLink = within(nav).getByRole("link", { name: "Alunos" });
      const exercisesLink = within(nav).getByRole("link", { name: "Exercícios" });
      const homeLink = within(nav).getByRole("link", { name: "Início" });
      expect(studentsLink).not.toHaveAttribute("aria-current");
      expect(exercisesLink).toHaveAttribute("aria-current", "page");
      expect(homeLink).not.toHaveAttribute("aria-current");
      expect(within(nav).getAllByRole("link")).toHaveLength(5);
    }
    expect(
      within(screen.getByRole("banner")).getByText("Exercícios"),
    ).toBeInTheDocument();
  });

  it("does not mark an unrelated prefix active", () => {
    for (const path of [
      "/personal/students-arquivados",
      "/personal/exercises-legados",
      "/personal/workouts-legados",
    ]) {
      pathname.mockReturnValue(path);
      const { unmount } = render(
        <PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>,
      );
      for (const nav of screen.getAllByRole("navigation")) {
        expect(within(nav).getByRole("link", { name: "Alunos" })).not.toHaveAttribute(
          "aria-current",
        );
        expect(within(nav).getByRole("link", { name: "Exercícios" })).not.toHaveAttribute(
          "aria-current",
        );
      }
      unmount();
    }
  });

  it("renders the richer grouped sidebar and honest analytics topbar", () => {
    pathname.mockReturnValue("/personal/dashboard");
    render(
      <PersonalAppShell
        identity={identity}
        todayLabel="sexta-feira, 25 de setembro de 2026"
      >
        <h1>Painel pessoal</h1>
      </PersonalAppShell>,
    );

    for (const nav of screen.getAllByRole("navigation")) {
      const dashboardLink = within(nav).getByRole("link", { name: "Dashboard" });
      expect(dashboardLink).toHaveAttribute("href", "/personal/dashboard");
      expect(dashboardLink).toHaveAttribute("aria-current", "page");
      expect(within(nav).getByRole("link", { name: "Início" })).not.toHaveAttribute(
        "aria-current",
      );
      expect(within(nav).getAllByRole("link")).toHaveLength(5);
    }

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Dashboard")).toBeInTheDocument();
    expect(
      within(banner).getByText("sexta-feira, 25 de setembro de 2026"),
    ).toBeInTheDocument();
    expect(within(banner).getAllByText(identity.name)).toHaveLength(2);
    expect(
      within(banner).getByLabelText(`Menu da conta de ${identity.name}`),
    ).toBeInTheDocument();
    expect(
      within(banner).queryByRole("link", { name: "Cadastrar exercício" }),
    ).toBeNull();
    for (const label of [
      "Relatórios",
      "Financeiro",
      "Mensagens",
      "Agenda",
      "Configurações",
      "Suporte",
    ]) {
      const plannedItems = screen.getAllByText(label);
      for (const plannedItem of plannedItems) {
        expect(plannedItem.closest("a")).toBeNull();
        expect(plannedItem.parentElement).toHaveTextContent("Planejado");
      }
    }
  });

  it("distinguishes operational Home from analytics Dashboard", () => {
    pathname.mockReturnValue("/personal");
    render(
      <PersonalAppShell identity={identity}>
        <h1>Sua base em foco</h1>
      </PersonalAppShell>,
    );

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Início")).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "Gerenciar alunos" }),
    ).toHaveAttribute("href", "/personal/students");
    for (const nav of screen.getAllByRole("navigation")) {
      expect(within(nav).getByRole("link", { name: "Início" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(within(nav).getByRole("link", { name: "Dashboard" })).not.toHaveAttribute(
        "aria-current",
      );
    }
  });

  it.each([
    "/personal/students",
    "/personal/dashboard",
    "/personal/exercises/new",
  ])("does not show unrelated header actions on %s", (path) => {
    pathname.mockReturnValue(path);
    render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);
    expect(screen.queryByRole("link", { name: "Cadastrar exercício" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Gerenciar alunos" })).toBeNull();
  });

  it("shows exercise creation from the exercise catalog", () => {
    pathname.mockReturnValue("/personal/exercises");
    render(<PersonalAppShell identity={identity}>Catálogo</PersonalAppShell>);
    expect(screen.getByRole("link", { name: "Cadastrar exercício" })).toHaveAttribute(
      "href",
      "/personal/exercises/new",
    );
  });

  it.each([
    "/personal/workouts",
    "/personal/workouts/new",
    "/personal/workouts/00000000-0000-4000-8000-000000000001",
  ])("marks the training plan section active at %s", (path) => {
    pathname.mockReturnValue(path);
    render(<PersonalAppShell identity={identity}>Planos</PersonalAppShell>);
    for (const nav of screen.getAllByRole("navigation")) {
      expect(within(nav).getByRole("link", { name: "Treinos" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(within(nav).getAllByRole("link")).toHaveLength(5);
    }
    expect(within(screen.getByRole("banner")).getByText("Treinos")).toBeInTheDocument();
  });

  it("shows the new plan action from the training plan list", () => {
    pathname.mockReturnValue("/personal/workouts");
    render(<PersonalAppShell identity={identity}>Treinos</PersonalAppShell>);
    expect(screen.getByRole("link", { name: "Novo treino" })).toHaveAttribute(
      "href",
      "/personal/workouts/new",
    );
  });

  it("opens the account menu with a profile link and signs out through Better Auth", async () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    fireEvent.click(screen.getByLabelText(`Menu da conta de ${identity.name}`));
    expect(screen.getByRole("link", { name: "Ver perfil" })).toHaveAttribute(
      "href",
      "/personal/profile",
    );
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso");
  });

  it("keeps the account menu open and reports a safe message when sign-out fails", async () => {
    signOut.mockResolvedValueOnce({ error: { message: "sensitive upstream detail" } });
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    fireEvent.click(screen.getByLabelText(`Menu da conta de ${identity.name}`));
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível sair. Tente novamente.",
    );
    expect(screen.queryByText("sensitive upstream detail")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
