// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isUpdateNoticeSuppressed,
  setUpdateNoticeOverlayOpen,
} from "@/components/pwa/update-notice-overlay";
import { PersonalAppShell } from "./personal-app-shell";

const { pathname, replace, signOut } = vi.hoisted(() => ({
  pathname: vi.fn(),
  replace: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: pathname,
  useRouter: () => ({ refresh: vi.fn(), replace }),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut } }));

const identity = {
  userId: "canonical-user",
  name: "Carlos Personal",
  email: "personal@example.test",
  role: "PERSONAL" as const,
  personalProfileId: "canonical-profile",
};

function renderShell(route = "/personal/students") {
  pathname.mockReturnValue(route);
  return render(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);
}

function openDrawer() {
  fireEvent.click(screen.getByRole("button", { name: "Abrir menu de navegação" }));
  return screen.getByRole("dialog", { name: "Menu de navegação" });
}

function stubMatchMedia({
  lg = false,
  reducedMotion = false,
}: {
  lg?: boolean;
  reducedMotion?: boolean;
} = {}) {
  let desktopMatches = lg;
  const desktopListeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => {
    const isDesktop = query.includes("min-width: 1024px");
    const isReduced = query.includes("prefers-reduced-motion");
    return {
      addEventListener: (_type: string, listener: () => void) => {
        if (isDesktop) desktopListeners.add(listener);
      },
      addListener: (listener: () => void) => {
        if (isDesktop) desktopListeners.add(listener);
      },
      dispatchEvent: () => false,
      get matches() {
        return isReduced ? reducedMotion : isDesktop ? desktopMatches : false;
      },
      media: query,
      onchange: null,
      removeEventListener: (_type: string, listener: () => void) => {
        if (isDesktop) desktopListeners.delete(listener);
      },
      removeListener: (listener: () => void) => {
        if (isDesktop) desktopListeners.delete(listener);
      },
    };
  });
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    setLg(matches: boolean) {
      desktopMatches = matches;
      for (const listener of Array.from(desktopListeners)) listener();
    },
  };
}

describe("PersonalDrawer (menu gaveta B56)", () => {
  beforeEach(() => {
    replace.mockReset();
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    vi.unstubAllGlobals();
  });

  it("renders the drawer and backdrop in a body portal above the shell, with inert background and scroll lock", async () => {
    renderShell();
    const banner = screen.getByRole("banner");
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("aria-controls", "personal-mobile-drawer");

    const dialog = openDrawer();
    const overlay = screen.getByTestId("personal-drawer-overlay");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("id", "personal-mobile-drawer");
    expect(dialog).toHaveClass(
      "left-0",
      "z-50",
      "w-[304px]",
      "max-w-[calc(100vw-4rem)]",
      "touch-pan-y",
      "lg:hidden",
    );
    expect(overlay).toHaveClass("fixed", "inset-0", "z-40", "bg-black/60", "lg:hidden");
    expect(screen.getByTestId("personal-drawer-header")).toHaveClass(
      "h-[calc(56px+env(safe-area-inset-top,0px))]",
      "pl-2.5",
      "pr-4",
      "pt-[env(safe-area-inset-top,0px)]",
    );
    const logoBox = screen.getByTestId("personal-drawer-logo");
    expect(logoBox).toHaveClass(
      "h-12",
      "w-[97px]",
      "shrink-0",
      "items-center",
      "justify-center",
      "rounded-[8px]",
      "bg-black",
      "p-1.5",
    );
    const drawLogo = logoBox.querySelector('img[src="/brand/sulco-fitapp-logo.png"]');
    expect(drawLogo).not.toBeNull();
    expect(drawLogo).toHaveClass("h-9", "w-auto");
    expect(
      within(dialog).getByRole("navigation", { name: "Navegação do menu" }),
    ).toHaveClass("touch-pan-y", "overflow-y-auto");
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
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Fechar menu de navegação" }),
      ).toHaveFocus(),
    );
  });

  it("shows the exact B56 groups, links, disabled planned items and real account footer without repeating tabs", () => {
    renderShell();
    const dialog = openDrawer();
    for (const group of ["Principal", "Gestão", "Conta"]) {
      const heading = within(dialog).getByRole("heading", { name: group });
      expect(heading).toBeInTheDocument();
      expect(heading).toHaveClass("uppercase", "tracking-[0.12em]");
    }

    for (const [name, href] of [
      ["Dashboard", "/personal/dashboard"],
      ["Exercícios", "/personal/exercises"],
      ["Meu perfil", "/personal/profile"],
    ] as const) {
      expect(within(dialog).getByRole("link", { name })).toHaveAttribute("href", href);
    }
    for (const hiddenTab of ["Painel", "Alunos", "Treinos", "Convites", "Início"]) {
      expect(within(dialog).queryByRole("link", { name: hiddenTab })).toBeNull();
    }
    for (const planned of [
      "Relatórios",
      "Financeiro",
      "Mensagens",
      "Agenda",
      "Configurações",
      "Suporte",
    ]) {
      const label = within(dialog).getByText(planned);
      const item = label.closest('[aria-disabled="true"]');
      expect(item).not.toBeNull();
      expect(item?.closest("a, button")).toBeNull();
      expect(item).toHaveTextContent("Planejado");
      const badge = within(item as HTMLElement).getByText("Planejado");
      expect(badge).toHaveClass(
        "inline-flex",
        "h-[18px]",
        "w-[68px]",
        "items-center",
        "justify-center",
        "rounded-full",
        "border",
        "border-border",
        "uppercase",
        "tracking-wide",
      );
    }

    expect(within(dialog).getByText("CP")).toBeInTheDocument();
    expect(within(dialog).getByText(identity.name)).toBeInTheDocument();
    expect(within(dialog).getByText(identity.email)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sair" })).toHaveClass(
      "text-ink-primary",
    );
    expect(within(dialog).getByRole("button", { name: "Sair" })).not.toHaveClass(
      "text-danger-text",
    );
    expect(within(dialog).queryByText("Nome do Personal")).toBeNull();
  });

  it("marks the current route in the drawer without marking unrelated items", () => {
    renderShell("/personal/exercises");
    const dialog = openDrawer();
    expect(within(dialog).getByRole("link", { name: "Exercícios" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(dialog).getByRole("link", { name: "Exercícios" })).toHaveClass(
      "bg-hover",
      "text-ink-brand",
    );
    expect(within(dialog).getByRole("link", { name: "Dashboard" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(dialog).getByRole("link", { name: "Meu perfil" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("keeps Convites active in the tab bar and marks no drawer item on invite routes", () => {
    renderShell("/personal/invites");
    const mobileNav = screen.getByRole("navigation", {
      name: "Navegação principal no celular",
    });
    expect(within(mobileNav).getByRole("link", { name: "Convites" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getByRole("link", { name: "Painel" })).not.toHaveAttribute(
      "aria-current",
    );
    const dialog = openDrawer();
    expect(within(dialog).queryByRole("link", { name: "Painel" })).toBeNull();
    expect(within(dialog).queryByRole("link", { name: "Convites" })).toBeNull();
    for (const link of within(dialog).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("suppresses the PWA update notice while open and releases it when closed", async () => {
    renderShell();
    expect(isUpdateNoticeSuppressed()).toBe(false);
    const dialog = openDrawer();
    expect(isUpdateNoticeSuppressed()).toBe(true);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fechar menu de navegação" }),
    );
    await waitFor(() => expect(screen.queryByTestId("personal-drawer")).toBeNull());
    expect(isUpdateNoticeSuppressed()).toBe(false);
    setUpdateNoticeOverlayOpen("test-overlay", false);
  });

  it("closes on the X, returns focus to the hamburger and releases inert/scroll lock", async () => {
    renderShell();
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    const dialog = openDrawer();
    const overlay = screen.getByTestId("personal-drawer-overlay");
    const background = Array.from(document.body.children).find(
      (child) => child !== dialog && child !== overlay,
    ) as HTMLElement;

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fechar menu de navegação" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(background).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("closes on Escape and returns focus to the hamburger", async () => {
    renderShell();
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    openDrawer();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
  });

  it("closes on backdrop click (not pointerdown), returns focus to the hamburger and releases locks", async () => {
    const user = userEvent.setup();
    renderShell();
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    openDrawer();
    const overlay = screen.getByTestId("personal-drawer-overlay");

    fireEvent.pointerDown(overlay);
    expect(screen.getByRole("dialog", { name: "Menu de navegação" })).toBeInTheDocument();

    await user.click(overlay);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("closes when the pathname changes while open", async () => {
    const view = renderShell("/personal/students");
    openDrawer();
    pathname.mockReturnValue("/personal/dashboard");
    view.rerender(<PersonalAppShell identity={identity}>Conteúdo</PersonalAppShell>);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("closes when the desktop (min-width: 1024px) media query matches", async () => {
    const media = stubMatchMedia({ lg: false });
    renderShell();
    openDrawer();
    expect(screen.getByRole("dialog", { name: "Menu de navegação" })).toBeInTheDocument();

    act(() => media.setLg(true));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("closes on swipe to the left and returns focus to the hamburger", async () => {
    renderShell();
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    const dialog = openDrawer();
    fireEvent.pointerDown(dialog, { clientX: 260, clientY: 120 });
    fireEvent.pointerUp(dialog, { clientX: 170, clientY: 124 });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(trigger).toHaveFocus();
  });

  it("closes when choosing an item and does not restore focus to the hamburger", async () => {
    renderShell();
    const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
    const dialog = openDrawer();
    const link = within(dialog).getByRole("link", { name: "Meu perfil" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
    expect(trigger).not.toHaveFocus();
  });

  it("traps Tab inside the open drawer, skipping disabled planned items", async () => {
    renderShell();
    const dialog = openDrawer();
    const close = within(dialog).getByRole("button", {
      name: "Fechar menu de navegação",
    });
    const sair = within(dialog).getByRole("button", { name: "Sair" });
    await waitFor(() => expect(close).toHaveFocus());
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(sair).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(close).toHaveFocus();
  });

  it("signs out from the drawer through the same Better Auth flow", async () => {
    renderShell();
    const dialog = openDrawer();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/acesso");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu de navegação" })).toBeNull(),
    );
  });

  it("removes the drawer immediately after closing when reduced motion is preferred", async () => {
    stubMatchMedia({ reducedMotion: true });
    renderShell();
    const dialog = openDrawer();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fechar menu de navegação" }),
    );
    await waitFor(() => expect(screen.queryByTestId("personal-drawer")).toBeNull());
  });
});
