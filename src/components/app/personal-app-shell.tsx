"use client";

import {
  IconBarbell,
  IconCalendar,
  IconChartBar,
  IconChevronDown,
  IconHelpCircle,
  IconHome,
  IconLayoutDashboard,
  IconLogout,
  IconMessageCircle,
  IconPlus,
  IconReceipt,
  IconSettings,
  IconUserCircle,
  IconUsers,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AuthenticatedPersonal } from "@/lib/auth/personal-access";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

interface IconProps {
  "aria-hidden"?: boolean | "true" | "false";
  className?: string;
  size?: number;
  stroke?: number;
}

type IconLike = ComponentType<IconProps>;

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const navigationGroups = [
  {
    items: [
      { href: "/personal", icon: IconHome, label: "Início" },
      { href: "/personal/dashboard", icon: IconLayoutDashboard, label: "Dashboard" },
      { href: "/personal/students", icon: IconUsers, label: "Alunos" },
      { href: "/personal/exercises", icon: IconBarbell, label: "Exercícios" },
      { href: "/personal/workouts", icon: IconBarbell, label: "Treinos" },
      { icon: IconChartBar, label: "Relatórios", planned: true },
    ],
    label: "Principal",
  },
  {
    items: [
      { icon: IconReceipt, label: "Financeiro", planned: true },
      { icon: IconMessageCircle, label: "Mensagens", planned: true },
      { icon: IconCalendar, label: "Agenda", planned: true },
    ],
    label: "Gestão",
  },
  {
    items: [
      { icon: IconSettings, label: "Configurações", planned: true },
      { icon: IconHelpCircle, label: "Suporte", planned: true },
    ],
    label: "Conta",
  },
] as const;

const mobileNavigation = [
  { href: "/personal", icon: IconHome, label: "Início" },
  { href: "/personal/dashboard", icon: IconLayoutDashboard, label: "Dashboard" },
  { href: "/personal/students", icon: IconUsers, label: "Alunos" },
  { href: "/personal/exercises", icon: IconBarbell, label: "Exercícios" },
  { href: "/personal/workouts", icon: IconBarbell, label: "Treinos" },
] as const;

interface PersonalAppShellProps {
  identity: AuthenticatedPersonal;
  todayLabel?: string;
  children: ReactNode;
}

export function PersonalAppShell({
  children,
  identity,
  todayLabel,
}: PersonalAppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const accountMenuRef = useRef<HTMLDetailsElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const pageTitle = getPageTitle(pathname);
  const isInicio = pathname === "/personal";
  const isExercises = pathname === "/personal/exercises";
  const isTrainingPlans = pathname === "/personal/workouts";

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await authClient.signOut();
      if (error) {
        setSignOutError("Não foi possível sair. Tente novamente.");
        return;
      }
      router.replace("/acesso");
    } catch {
      setSignOutError("Não foi possível sair. Tente novamente.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-page text-ink-primary">
      <a
        className={cn(
          "sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-surface focus:px-4 focus:not-sr-only",
          focus,
        )}
        href="#conteudo-personal"
      >
        Pular para o conteúdo
      </a>
      <aside
        aria-label="Barra lateral de navegação"
        className="fixed inset-y-0 left-0 z-20 hidden h-dvh w-64 flex-col border-r border-border bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] lg:flex"
      >
        <div className="flex shrink-0 items-center pb-4">
          <Link
            aria-label="Sulco FitApp"
            className={cn("flex min-h-11 shrink-0 items-center rounded-lg", focus)}
            href="/personal"
          >
            <span className="inline-flex shrink-0 items-center rounded-md bg-black p-1.5">
              {/* biome-ignore lint/performance/noImgElement: brand mark loads without the next/image loader, which breaks without a configured image pipeline */}
              <img
                alt=""
                className="h-9 w-auto"
                decoding="async"
                height={181}
                src="/brand/sulco-fitapp-logo.png"
                width={427}
              />
            </span>
          </Link>
        </div>

        <div aria-hidden="true" className="h-px shrink-0 bg-border" />

        <nav
          aria-label="Navegação principal"
          className="personal-sidebar-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto py-4 pl-1.5 pr-2"
        >
          {navigationGroups.map((group) => (
            <section className="shrink-0" key={group.label}>
              <h2 className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-tertiary">
                {group.label}
              </h2>
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <li key={item.label}>
                    {"href" in item ? (
                      <NavigationLink
                        active={isRouteActive(pathname, item.href)}
                        href={item.href}
                        icon={item.icon}
                        label={item.label}
                      />
                    ) : (
                      <PlannedNavigationItem icon={item.icon} label={item.label} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>

        <div aria-hidden="true" className="h-px shrink-0 bg-border" />

        <footer className="shrink-0 pt-4">
          <IdentityCard identity={identity} />
        </footer>
      </aside>

      <div className="min-h-dvh min-w-0 pb-[calc(var(--spacing-nav)+var(--spacing-safe-bottom))] lg:ml-64 lg:pb-0">
        {/* viewportFit "cover" + status bar translúcida (PWA instalado no iOS): o header fixo
            no topo soma a safe area de cima, como a sidebar e a barra inferior já fazem. */}
        <header className="sticky top-0 z-10 border-b border-border bg-surface px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 sm:px-6 lg:px-8">
          <div className="mx-auto flex min-h-11 w-full max-w-[1360px] items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="hidden text-xs font-semibold uppercase tracking-[0.1em] text-ink-tertiary sm:block">
                Sulco FitApp
              </p>
              <h2 className="truncate font-display text-lg tracking-normal sm:text-xl">
                {pageTitle}
              </h2>
            </div>
            <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
              {todayLabel ? (
                <span className="hidden whitespace-nowrap text-xs text-ink-tertiary xl:inline">
                  {todayLabel}
                </span>
              ) : null}
              {isInicio ? (
                <Button asChild className="min-h-11 shrink-0 px-3 sm:px-4">
                  <Link href="/personal/students">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Gerenciar alunos
                  </Link>
                </Button>
              ) : null}
              {isExercises ? (
                <Button asChild className="min-h-11 shrink-0 px-3 sm:px-4">
                  <Link href="/personal/exercises/new">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Cadastrar exercício
                  </Link>
                </Button>
              ) : null}
              {isTrainingPlans ? (
                <Button asChild className="min-h-11 shrink-0 px-3 sm:px-4">
                  <Link href="/personal/workouts/new">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Novo treino
                  </Link>
                </Button>
              ) : null}
              <details ref={accountMenuRef} className="group relative shrink-0">
                <summary
                  aria-label={`Menu da conta de ${identity.name}`}
                  className={cn(
                    "flex min-h-11 max-w-[min(64vw,20rem)] list-none cursor-pointer items-center gap-2 rounded-lg border border-border bg-page px-2 py-1 text-left hover:bg-hover [&::-webkit-details-marker]:hidden",
                    focus,
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-brand-400/25 bg-brand-400/10 text-xs font-bold text-ink-brand"
                  >
                    {getInitials(identity.name)}
                  </span>
                  <span className="hidden min-w-0 md:block">
                    <span className="block max-w-40 truncate text-sm font-semibold">
                      {identity.name}
                    </span>
                    <span className="block max-w-40 truncate text-xs text-ink-secondary">
                      {identity.email}
                    </span>
                  </span>
                  <IconChevronDown aria-hidden="true" className="shrink-0" size={16} />
                </summary>
                <div className="absolute right-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-elevated p-2 shadow-lg">
                  <div className="border-b border-border px-3 pb-2">
                    <p className="text-xs font-semibold text-ink-secondary">
                      Conta do personal
                    </p>
                    <p className="mt-1 truncate text-sm font-semibold text-ink-primary">
                      {identity.name}
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      {identity.email}
                    </p>
                  </div>
                  <Link
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-ink-primary hover:bg-hover",
                      focus,
                    )}
                    href="/personal/profile"
                    onClick={() => accountMenuRef.current?.removeAttribute("open")}
                  >
                    <IconUserCircle aria-hidden="true" size={18} />
                    Ver perfil
                  </Link>
                  <Button
                    className="w-full justify-start text-danger-text hover:bg-danger-bg"
                    disabled={signingOut}
                    onClick={() => void signOut()}
                    variant="ghost"
                  >
                    <IconLogout aria-hidden="true" size={18} />
                    {signingOut ? "Saindo…" : "Sair"}
                  </Button>
                  {signOutError ? (
                    <p className="px-3 pb-2 text-sm text-danger-text" role="alert">
                      {signOutError}
                    </p>
                  ) : null}
                </div>
              </details>
            </div>
          </div>
        </header>

        <main
          className="mx-auto w-full max-w-[1360px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7"
          id="conteudo-personal"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>

      <nav
        aria-label="Navegação principal no celular"
        className="fixed inset-x-0 bottom-0 z-20 flex min-h-[calc(var(--spacing-nav)+var(--spacing-safe-bottom))] items-center border-t border-border bg-surface px-2 pb-safe-bottom lg:hidden"
      >
        {mobileNavigation.map(({ href, icon: Icon, label }) => {
          const active = isRouteActive(pathname, href);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-12 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold sm:text-xs",
                focus,
                active ? "bg-hover text-ink-brand" : "text-ink-secondary hover:bg-hover",
              )}
              href={href}
              key={href}
            >
              <Icon aria-hidden="true" size={19} stroke={1.8} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function NavigationLink({
  active,
  href,
  icon: Icon,
  label,
}: {
  active: boolean;
  href: string;
  icon: IconLike;
  label: string;
}) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-semibold hover:bg-hover",
        focus,
        active ? "bg-hover text-ink-brand" : "text-ink-secondary",
      )}
      href={href}
    >
      <Icon aria-hidden="true" size={20} stroke={1.8} />
      <span>{label}</span>
    </Link>
  );
}

function PlannedNavigationItem({ icon: Icon, label }: { icon: IconLike; label: string }) {
  return (
    <div className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-ink-tertiary">
      <Icon aria-hidden="true" className="shrink-0" size={20} stroke={1.8} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{label}</span>
        <span className="shrink-0 rounded-full border border-border-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide">
          Planejado
        </span>
      </div>
    </div>
  );
}

function IdentityCard({ identity }: { identity: AuthenticatedPersonal }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border-muted bg-page p-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full border border-brand-400/25 bg-brand-400/10 text-xs font-bold text-ink-brand"
      >
        {getInitials(identity.name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{identity.name}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-secondary">
          {identity.email}
        </span>
      </span>
    </div>
  );
}

function isRouteActive(pathname: string, href: string) {
  // /personal é a raiz da área autenticada: só fica ativa nela mesma, não nas filhas.
  if (href === "/personal") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getPageTitle(pathname: string) {
  if (pathname === "/personal") return "Início";
  if (pathname === "/personal/dashboard") return "Dashboard";
  if (pathname === "/personal/profile") return "Meu perfil";
  if (pathname === "/personal/students" || pathname.startsWith("/personal/students/"))
    return "Alunos";
  if (pathname === "/personal/exercises" || pathname.startsWith("/personal/exercises/")) {
    return "Exercícios";
  }
  if (pathname === "/personal/workouts" || pathname.startsWith("/personal/workouts/"))
    return "Treinos";
  return "Sulco FitApp";
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");
}
