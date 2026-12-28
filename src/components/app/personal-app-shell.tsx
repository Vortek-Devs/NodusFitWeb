"use client";

import {
  IconBarbell,
  IconCalendar,
  IconChartBar,
  IconHelpCircle,
  IconHome,
  IconLayoutDashboard,
  IconMail,
  IconMessageCircle,
  IconPlus,
  IconReceipt,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, type ReactNode, useState } from "react";
import { PersonalAccountMenu } from "@/components/app/personal-account-menu";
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
  { href: "/personal", icon: IconLayoutDashboard, label: "Painel" },
  { href: "/personal/students", icon: IconUsers, label: "Alunos" },
  { href: "/personal/workouts", icon: IconBarbell, label: "Treinos" },
  { href: "/personal/invites", icon: IconMail, label: "Convites" },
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
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const pageTitle = getPageTitle(pathname);
  const mobilePageTitle = getMobilePageTitle(pathname);
  const isInicio = pathname === "/personal";
  const isExercises = pathname === "/personal/exercises";
  const isTrainingPlans = pathname === "/personal/workouts";
  const firstName = identity.name.trim().split(/\s+/)[0] || "";

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await authClient.signOut();
      if (error) {
        setSignOutError("Não foi possível sair. Tente novamente.");
        return false;
      }
      router.replace("/acesso");
      return true;
    } catch {
      setSignOutError("Não foi possível sair. Tente novamente.");
      return false;
    } finally {
      setSigningOut(false);
    }
  }

  const accountMenuProps = {
    identity,
    onSignOut: signOut,
    signOutError,
    signingOut,
  };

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

      <div className="min-h-dvh min-w-0 pb-[calc(78px+env(safe-area-inset-bottom))] lg:ml-64 lg:pb-0">
        {isInicio ? (
          <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold uppercase leading-[1.2] tracking-[1.4px] text-ink-brand">
                  SULCO FITAPP
                </span>
                <span className="rounded-pill bg-brand-400 px-2.5 py-1 font-mono text-[10px] font-bold uppercase leading-none tracking-[1px] text-on-brand">
                  PERSONAL
                </span>
              </div>
              <PersonalAccountMenu {...accountMenuProps} variant="mobile" />
            </div>
            <div className="mt-3 space-y-1">
              <h1 className="font-display text-[34px] uppercase leading-[38px] tracking-[0.2px] text-ink-primary">
                {firstName ? `OLÁ, ${firstName.toLocaleUpperCase("pt-BR")}` : "OLÁ"}
              </h1>
              <p className="text-sm leading-5 text-ink-tertiary">
                Seu painel de treinos e alunos.
              </p>
            </div>
          </div>
        ) : null}

        {/* viewportFit "cover": o header sticky soma UMA única vez a safe area de cima;
            no desktop os utilitários lg restauram o padding original. */}
        <header
          className={cn(
            "sticky top-0 z-10",
            isInicio
              ? "hidden lg:block lg:border-b lg:border-border lg:bg-surface lg:px-8 lg:pb-3 lg:pt-[calc(0.75rem+env(safe-area-inset-top))]"
              : "bg-page px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 lg:border-b lg:border-border lg:bg-surface lg:px-8",
          )}
        >
          <div className="mx-auto flex min-h-11 w-full max-w-[1360px] items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="hidden text-xs font-semibold uppercase tracking-[0.1em] text-ink-tertiary lg:block">
                Sulco FitApp
              </p>
              {!isInicio && mobilePageTitle !== pageTitle ? (
                <h2 className="truncate font-display text-[28px] uppercase leading-none tracking-normal text-ink-primary lg:text-xl lg:normal-case lg:tracking-normal">
                  <span className="lg:hidden">{mobilePageTitle}</span>
                  <span className="hidden lg:inline">{pageTitle}</span>
                </h2>
              ) : (
                <h2
                  className={cn(
                    "truncate font-display tracking-normal text-ink-primary",
                    isInicio
                      ? "text-xl"
                      : "text-[28px] uppercase leading-none lg:text-xl lg:normal-case",
                  )}
                >
                  {pageTitle}
                </h2>
              )}
            </div>
            <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
              {todayLabel ? (
                <span className="hidden whitespace-nowrap text-xs text-ink-tertiary xl:inline">
                  {todayLabel}
                </span>
              ) : null}
              {isInicio ? (
                <Button
                  asChild
                  className="hidden min-h-11 shrink-0 px-3 sm:px-4 lg:inline-flex"
                >
                  <Link href="/personal/students">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Gerenciar alunos
                  </Link>
                </Button>
              ) : null}
              {isExercises ? (
                <Button
                  asChild
                  className="hidden min-h-11 shrink-0 px-3 sm:px-4 lg:inline-flex"
                >
                  <Link href="/personal/exercises/new">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Cadastrar exercício
                  </Link>
                </Button>
              ) : null}
              {isTrainingPlans ? (
                <Button
                  asChild
                  className="hidden min-h-11 shrink-0 px-3 sm:px-4 lg:inline-flex"
                >
                  <Link href="/personal/workouts/new">
                    <IconPlus aria-hidden="true" size={17} stroke={1.8} />
                    Novo treino
                  </Link>
                </Button>
              ) : null}
              <div className="hidden lg:block">
                <PersonalAccountMenu {...accountMenuProps} variant="desktop" />
              </div>
              {!isInicio ? (
                <PersonalAccountMenu {...accountMenuProps} variant="mobile" />
              ) : null}
            </div>
          </div>
        </header>

        <main
          className={cn(
            "mx-auto w-full max-w-[1360px] py-4 sm:px-6 lg:px-8 lg:py-7",
            isInicio ? "px-5" : "px-4",
          )}
          id="conteudo-personal"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>

      <nav
        aria-label="Navegação principal no celular"
        className="fixed inset-x-0 bottom-0 z-20 flex h-[calc(78px+env(safe-area-inset-bottom))] items-stretch border-t border-border bg-surface px-2 pb-[calc(12px+env(safe-area-inset-bottom))] pt-[6px] lg:hidden"
      >
        {mobileNavigation.map(({ href, icon: Icon, label }) => {
          const active = isRouteActive(pathname, href);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[10px] font-bold leading-[14px] transition-colors",
                focus,
                active ? "text-ink-brand" : "text-ink-tertiary hover:bg-hover",
              )}
              href={href}
              key={href}
            >
              <span className="relative flex h-7 w-12 items-center justify-center">
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-3 left-1/2 h-[3px] w-[26px] -translate-x-1/2 rounded-[2px] bg-ink-brand"
                  />
                ) : null}
                <Icon aria-hidden="true" size={24} stroke={2} />
              </span>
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
  if (pathname === "/personal/invites" || pathname.startsWith("/personal/invites/"))
    return "Convites";
  if (pathname === "/personal/students" || pathname.startsWith("/personal/students/"))
    return "Alunos";
  if (pathname === "/personal/exercises" || pathname.startsWith("/personal/exercises/")) {
    return "Exercícios";
  }
  if (pathname === "/personal/workouts" || pathname.startsWith("/personal/workouts/"))
    return "Treinos";
  return "Sulco FitApp";
}

function getMobilePageTitle(pathname: string) {
  if (pathname === "/personal") return "Painel";
  if (pathname === "/personal/students") return "Meus alunos";
  if (pathname.startsWith("/personal/students/")) return "Aluno";
  if (pathname === "/personal/invites" || pathname.startsWith("/personal/invites/"))
    return "Convites";
  if (pathname === "/personal/workouts" || pathname.startsWith("/personal/workouts/"))
    return "Treinos";
  if (pathname === "/personal/exercises" || pathname.startsWith("/personal/exercises/")) {
    return "Exercícios";
  }
  if (pathname === "/personal/dashboard") return "Dashboard";
  if (pathname === "/personal/profile") return "Meu perfil";
  return getPageTitle(pathname);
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
