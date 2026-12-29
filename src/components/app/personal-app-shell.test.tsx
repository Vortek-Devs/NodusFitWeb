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
import { isUpdateNoticeSuppressed } from "@/components/pwa/update-notice-overlay";
import { PersonalAppShell } from "./personal-app-shell";

const { refresh, pathname, replace, signOut } = vi.hoisted(() => ({
  refresh: vi.fn(),
  pathname: vi.fn(),
  replace: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: pathname,
  useRouter: () => ({ refresh, replace }),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut } }));
const identity = {
  userId: "canonical-user",
  name: "Carlos Personal",
  email: "personal@example.test",
  role: "PERSONAL" as const,
  personalProfileId: "canonical-profile",
};
describe("PersonalAppShell", () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
  });
  beforeEach(() => {
    pathname.mockReturnValue("/personal/students");
    refresh.mockReset();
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

  it("preserves the desktop shell while mobile has topbar 56, four App tabs and 78px safe-area bar", () => {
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
      "z-30",
      "bg-surface",
      "lg:z-10",
      "lg:border-b",
      "lg:border-border",
    );
    expect(mainHeader).not.toHaveClass("pt-[max(12px,env(safe-area-inset-top))]");

    const topbar = screen.getByTestId("personal-mobile-topbar");
    expect(topbar).toHaveClass("ptopbar", "lg:hidden");
    const menuButton = within(topbar).getByRole("button", {
      name: "Abrir menu de navegação",
    });
    const logoLink = within(topbar).getByRole("link", { name: "Sulco FitApp" });
    expect(menuButton.nextElementSibling).toBe(logoLink);
    expect(menuButton).toHaveClass("size-11", "rounded-full", "focus-visible:outline-2");
    expect(menuButton).toHaveAttribute("aria-controls", "personal-mobile-drawer");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(logoLink).toHaveAttribute("href", "/personal");
    const logo = topbar.querySelector('img[src="/brand/sulco-fitapp-logo.png"]');
    expect(logo).not.toBeNull();
    expect(logo).toHaveAttribute("alt", "");
    expect(logo).toHaveAttribute("width", "427");
    expect(logo).toHaveAttribute("height", "181");
    const avatar = within(topbar).getByLabelText(
      `Abrir menu da conta de ${identity.name}`,
    );
    expect(avatar).toHaveClass("size-11", "rounded-full");
    expect(within(avatar).getByText("CP")).toHaveClass("size-8", "rounded-full");

    const mobileHeading = screen.getByTestId("personal-mobile-heading");
    expect(within(mobileHeading).getByText("Painel do personal")).toHaveClass(
      "text-[10px]",
      "uppercase",
      "text-ink-tertiary",
    );
    expect(
      within(mobileHeading).getByRole("heading", { name: "Meus alunos" }),
    ).toHaveClass("font-display", "text-[28px]", "uppercase");

    const main = screen.getByRole("main");
    expect(main.parentElement).toHaveClass(
      "min-h-dvh",
      "min-w-0",
      "pb-[calc(78px+env(safe-area-inset-bottom))]",
      "lg:ml-64",
      "lg:pb-0",
    );
    expect(main).toHaveClass("px-4", "pb-4", "pt-4", "lg:px-8", "lg:py-7");

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(mobileNav).toHaveClass(
      "fixed",
      "inset-x-0",
      "bottom-0",
      "z-20",
      "border-t",
      "border-border",
      "bg-surface",
      "h-[calc(78px+env(safe-area-inset-bottom))]",
      "pb-[calc(12px+env(safe-area-inset-bottom))]",
      "pt-[6px]",
      "lg:hidden",
    );
    const links = within(mobileNav).getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links.map((link) => link.textContent)).toEqual([
      "Painel",
      "Alunos",
      "Treinos",
      "Convites",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/personal",
      "/personal/students",
      "/personal/workouts",
      "/personal/invites",
    ]);
    expect(within(mobileNav).queryByRole("link", { name: "Dashboard" })).toBeNull();
    expect(within(mobileNav).queryByRole("link", { name: "Exercícios" })).toBeNull();

    const activeMobile = within(mobileNav).getByRole("link", { name: "Alunos" });
    expect(activeMobile).toHaveAttribute("aria-current", "page");
    expect(activeMobile).toHaveClass(
      "text-ink-brand",
      "font-bold",
      "items-center",
      "justify-center",
    );
    expect(activeMobile).toHaveTextContent("Alunos");
    const indicator = activeMobile.querySelector('span[aria-hidden="true"]');
    expect(indicator).not.toBeNull();
    expect(indicator).toHaveClass(
      "absolute",
      "-top-3",
      "h-[3px]",
      "w-[26px]",
      "rounded-[2px]",
      "bg-ink-brand",
    );
    const inactiveMobile = within(mobileNav).getByRole("link", { name: "Painel" });
    expect(inactiveMobile).not.toHaveAttribute("aria-current");
    expect(inactiveMobile).toHaveClass("text-ink-tertiary");
    expect(inactiveMobile.querySelector('span[aria-hidden="true"]')).toBeNull();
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
    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    expect(within(desktopNav).getByRole("link", { name: "Início" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getByRole("link", { name: "Alunos" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Exercícios" })).toHaveAttribute(
      "href",
      "/personal/exercises",
    );
    expect(
      within(desktopNav).getByRole("link", { name: "Exercícios" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(desktopNav).getByRole("link", { name: "Dashboard" }),
    ).not.toHaveAttribute("aria-current");
    expect(within(desktopNav).getAllByRole("link")).toHaveLength(5);

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getAllByRole("link")).toHaveLength(4);
    expect(within(mobileNav).getByRole("link", { name: "Alunos" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getByRole("link", { name: "Painel" })).not.toHaveAttribute(
      "aria-current",
    );

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Alunos")).toBeInTheDocument();
    const mobileHeading = screen.getByTestId("personal-mobile-heading");
    expect(within(mobileHeading).getByText("Painel do personal")).toBeInTheDocument();
    expect(
      within(mobileHeading).getByRole("heading", {
        name: path.endsWith("/real-student") ? "Aluno" : "Meus alunos",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(identity.email)).toHaveLength(2);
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

    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    expect(within(desktopNav).getByRole("link", { name: "Alunos" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getByRole("link", { name: "Exercícios" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Início" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getAllByRole("link")).toHaveLength(5);

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getAllByRole("link")).toHaveLength(4);
    for (const link of within(mobileNav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
    expect(
      within(screen.getByRole("banner")).getByText("Exercícios"),
    ).toBeInTheDocument();
  });

  it("marks Convites active only in the mobile tab bar", () => {
    pathname.mockReturnValue("/personal/invites");
    render(<PersonalAppShell identity={identity}>Convites</PersonalAppShell>);

    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    for (const link of within(desktopNav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getByRole("link", { name: "Convites" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(screen.getByRole("banner")).getByText("Convites")).toBeInTheDocument();
  });

  it("does not mark an unrelated prefix active", () => {
    for (const path of [
      "/personal/students-arquivados",
      "/personal/exercises-legados",
      "/personal/workouts-legados",
      "/personal/invites-legados",
    ]) {
      pathname.mockReturnValue(path);
      const { unmount } = render(
        <PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>,
      );
      const desktopNav = screen.getByRole("navigation", {
        name: "Navegação principal",
      });
      expect(
        within(desktopNav).getByRole("link", { name: "Alunos" }),
      ).not.toHaveAttribute("aria-current");
      expect(
        within(desktopNav).getByRole("link", { name: "Exercícios" }),
      ).not.toHaveAttribute("aria-current");
      const mobileNav = screen.getByRole("navigation", {
        name: "Navegação principal no celular",
      });
      for (const link of within(mobileNav).getAllByRole("link")) {
        expect(link).not.toHaveAttribute("aria-current");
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

    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    const dashboardLink = within(desktopNav).getByRole("link", { name: "Dashboard" });
    expect(dashboardLink).toHaveAttribute("href", "/personal/dashboard");
    expect(dashboardLink).toHaveAttribute("aria-current", "page");
    expect(within(desktopNav).getByRole("link", { name: "Início" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getAllByRole("link")).toHaveLength(5);

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getAllByRole("link")).toHaveLength(4);
    for (const link of within(mobileNav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Dashboard")).toBeInTheDocument();
    expect(
      within(banner).getByText("sexta-feira, 25 de setembro de 2026"),
    ).toBeInTheDocument();
    expect(within(banner).getAllByText(identity.name)).toHaveLength(1);
    expect(
      within(banner).getByLabelText(`Menu da conta de ${identity.name}`),
    ).toBeInTheDocument();

    const mobileAccount = screen.getByLabelText(
      `Abrir menu da conta de ${identity.name}`,
    );
    fireEvent.click(mobileAccount);
    const mobileDialog = screen.getByRole("dialog", { name: "Menu da conta" });
    expect(within(mobileDialog).getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "href",
      "/personal/profile",
    );
    expect(
      within(mobileDialog).getByRole("button", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(
      within(mobileDialog).getByRole("button", { name: "Sair" }),
    ).toBeInTheDocument();
    expect(within(mobileDialog).queryByRole("link", { name: "Exercícios" })).toBeNull();
    expect(within(mobileDialog).queryByRole("link", { name: "Dashboard" })).toBeNull();
    fireEvent.click(screen.getByLabelText(`Abrir menu da conta de ${identity.name}`));
    expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull();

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

  it("distinguishes operational Home from analytics Dashboard and shows the B56 mobile heading", () => {
    pathname.mockReturnValue("/personal");
    render(
      <PersonalAppShell identity={identity}>
        <h1>Conteúdo do painel</h1>
      </PersonalAppShell>,
    );

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Início")).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "Gerenciar alunos" }),
    ).toHaveAttribute("href", "/personal/students");

    const topbar = screen.getByTestId("personal-mobile-topbar");
    expect(
      within(topbar).getByRole("button", { name: "Abrir menu de navegação" }),
    ).toBeInTheDocument();
    const mobileHeading = screen.getByTestId("personal-mobile-heading");
    expect(within(mobileHeading).getByText("Sulco FitApp")).toHaveClass(
      "font-mono",
      "text-ink-brand",
    );
    expect(within(mobileHeading).getByText("Personal")).toHaveClass(
      "rounded-full",
      "bg-brand-400",
      "text-on-brand",
    );
    expect(
      within(mobileHeading).getByRole("heading", { name: "Olá, Carlos" }),
    ).toBeInTheDocument();
    expect(
      within(mobileHeading).getByText("Seu painel de treinos e alunos."),
    ).toBeInTheDocument();
    expect(within(mobileHeading).queryByText("Painel do personal")).toBeNull();

    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    expect(within(desktopNav).getByRole("link", { name: "Início" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(desktopNav).getByRole("link", { name: "Dashboard" }),
    ).not.toHaveAttribute("aria-current");

    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getByRole("link", { name: "Painel" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).queryByRole("link", { name: "Dashboard" })).toBeNull();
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
    const desktopNav = screen.getByRole("navigation", {
      name: "Navegação principal",
    });
    expect(within(desktopNav).getByRole("link", { name: "Treinos" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getAllByRole("link")).toHaveLength(5);
    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getByRole("link", { name: "Treinos" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getAllByRole("link")).toHaveLength(4);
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

  it("opens the desktop account menu with a profile link and signs out through Better Auth", async () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    const trigger = screen.getByLabelText(`Menu da conta de ${identity.name}`);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Menu da conta" });
    expect(within(dialog).getByRole("link", { name: "Ver perfil" })).toHaveAttribute(
      "href",
      "/personal/profile",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso");
  });

  it("keeps the desktop account menu open and reports a safe message when sign-out fails", async () => {
    signOut.mockResolvedValueOnce({ error: { message: "sensitive upstream detail" } });
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    fireEvent.click(screen.getByLabelText(`Menu da conta de ${identity.name}`));
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível sair. Tente novamente.",
    );
    expect(screen.queryByText("sensitive upstream detail")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Menu da conta" })).toBeInTheDocument();
  });

  it("keeps the update notice suppressed while the mobile sheet or desktop menu is open and returns on close", () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);
    expect(isUpdateNoticeSuppressed()).toBe(false);

    fireEvent.click(screen.getByLabelText(`Abrir menu da conta de ${identity.name}`));
    expect(isUpdateNoticeSuppressed()).toBe(true);
    fireEvent.click(screen.getByLabelText(`Abrir menu da conta de ${identity.name}`));
    expect(isUpdateNoticeSuppressed()).toBe(false);

    fireEvent.click(screen.getByLabelText(`Menu da conta de ${identity.name}`));
    expect(isUpdateNoticeSuppressed()).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(isUpdateNoticeSuppressed()).toBe(false);
  });

  it("opens Configurações in the mobile account sheet and refreshes canonical data", async () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    fireEvent.click(screen.getByLabelText(`Abrir menu da conta de ${identity.name}`));
    const dialog = screen.getByRole("dialog", { name: "Menu da conta" });
    expect(within(dialog).queryByRole("button", { name: "Perfil" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Configurações" }));

    expect(
      within(dialog).getByRole("heading", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: "Perfil" })).toBeNull();
    const backButton = within(dialog).getByRole("button", { name: "Voltar" });
    await waitFor(() => expect(backButton).toHaveFocus());
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Atualizar dados da conta" }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());

    fireEvent.click(backButton);
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Fechar menu da conta" }),
      ).toHaveFocus(),
    );
    expect(within(dialog).getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "href",
      "/personal/profile",
    );
  });

  it("renders the mobile sheet in a portal outside the header, locks the background and closes explicitly/outside/Escape/sign-out", async () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);
    const banner = screen.getByRole("banner");
    const trigger = screen.getByLabelText(`Abrir menu da conta de ${identity.name}`);
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Menu da conta" });
    const overlay = screen.getByTestId("account-menu-overlay");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(banner).not.toContainElement(dialog);
    expect(banner).not.toContainElement(overlay);
    expect(dialog.parentElement).toBe(document.body);
    expect(overlay.parentElement).toBe(document.body);
    const background = Array.from(document.body.children).find(
      (child) => child !== dialog && child !== overlay,
    ) as HTMLElement;
    expect(background).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    expect(within(dialog).getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "href",
      "/personal/profile",
    );
    expect(within(dialog).queryByRole("link", { name: "Exercícios" })).toBeNull();
    expect(within(dialog).queryByRole("link", { name: "Dashboard" })).toBeNull();
    expect(
      within(dialog).getByRole("button", { name: "Configurações" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(identity.name)).toBeInTheDocument();
    expect(within(dialog).getByText(identity.email)).toBeInTheDocument();

    const closeButton = within(dialog).getByRole("button", {
      name: "Fechar menu da conta",
    });
    expect(closeButton).toHaveTextContent("Fechar");
    await waitFor(() => expect(closeButton).toHaveFocus());
    fireEvent.click(closeButton);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
    expect(background).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");

    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Menu da conta" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
    expect(background).not.toHaveAttribute("inert");

    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Menu da conta" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
    expect(background).not.toHaveAttribute("inert");

    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Menu da conta" })).getByRole("button", {
        name: "Sair",
      }),
    );
    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso");
  });

  it("traps Tab only inside the mobile account sheet", async () => {
    render(<PersonalAppShell identity={identity}>Alunos</PersonalAppShell>);

    fireEvent.click(screen.getByLabelText(`Menu da conta de ${identity.name}`));
    const desktopDialog = screen.getByRole("dialog", { name: "Menu da conta" });
    expect(desktopDialog).toHaveAttribute("aria-modal", "false");
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
    const desktopSair = within(desktopDialog).getByRole("button", { name: "Sair" });
    desktopSair.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(desktopSair).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull(),
    );

    fireEvent.click(screen.getByLabelText(`Abrir menu da conta de ${identity.name}`));
    const mobileDialog = screen.getByRole("dialog", { name: "Menu da conta" });
    const closeButton = within(mobileDialog).getByRole("button", {
      name: "Fechar menu da conta",
    });
    const sairButton = within(mobileDialog).getByRole("button", { name: "Sair" });
    await waitFor(() => expect(closeButton).toHaveFocus());
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(sairButton).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(closeButton).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull(),
    );
  });
});
