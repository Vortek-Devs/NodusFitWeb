"use client";

import {
  IconBarbell,
  IconCalendar,
  IconChartBar,
  IconHelpCircle,
  IconLayoutDashboard,
  IconLogout,
  IconMessageCircle,
  IconReceipt,
  IconSettings,
  IconUser,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { setUpdateNoticeOverlayOpen } from "@/components/pwa/update-notice-overlay";
import type { AuthenticatedPersonal } from "@/lib/auth/personal-access";
import { cn } from "@/lib/utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const DRAWER_EXIT_MS = 250;

const drawerGroups = [
  {
    label: "Principal",
    items: [
      { href: "/personal/dashboard", icon: IconLayoutDashboard, label: "Dashboard" },
      { href: "/personal/exercises", icon: IconBarbell, label: "Exercícios" },
      { icon: IconChartBar, label: "Relatórios", planned: true },
    ],
  },
  {
    label: "Gestão",
    items: [
      { icon: IconReceipt, label: "Financeiro", planned: true },
      { icon: IconMessageCircle, label: "Mensagens", planned: true },
      { icon: IconCalendar, label: "Agenda", planned: true },
    ],
  },
  {
    label: "Conta",
    items: [
      { href: "/personal/profile", icon: IconUser, label: "Meu perfil" },
      { icon: IconSettings, label: "Configurações", planned: true },
      { icon: IconHelpCircle, label: "Suporte", planned: true },
    ],
  },
] as const;

export function PersonalDrawer({
  identity,
  onClose,
  onSignOut,
  open,
  pathname,
  signOutError,
  signingOut,
  triggerRef,
}: {
  identity: AuthenticatedPersonal;
  onClose: () => void;
  onSignOut: () => Promise<boolean>;
  open: boolean;
  pathname: string;
  signOutError: string;
  signingOut: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const [rendered, setRendered] = useState(open);
  const [exiting, setExiting] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const lockedOverflowRef = useRef<{ body: string; html: string } | null>(null);
  const inertElementsRef = useRef<HTMLElement[]>([]);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const releaseBackgroundLock = useCallback(() => {
    const previousOverflow = lockedOverflowRef.current;
    if (previousOverflow) {
      document.documentElement.style.overflow = previousOverflow.html;
      document.body.style.overflow = previousOverflow.body;
      lockedOverflowRef.current = null;
    }
    for (const element of inertElementsRef.current) element.removeAttribute("inert");
    inertElementsRef.current = [];
  }, []);

  const closeDrawer = useCallback(
    (restoreFocus: boolean) => {
      releaseBackgroundLock();
      onClose();
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onClose, releaseBackgroundLock, triggerRef],
  );

  useEffect(() => {
    if (open) {
      setRendered(true);
      setExiting(false);
      return;
    }
    if (!rendered) return;
    setExiting(true);
    const delay = prefersReducedMotion() ? 0 : DRAWER_EXIT_MS;
    const timer = window.setTimeout(() => {
      setRendered(false);
      setExiting(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  const previousPathnameRef = useRef(pathname);

  useEffect(() => {
    if (previousPathnameRef.current === pathname) return;
    previousPathnameRef.current = pathname;
    if (open) closeDrawer(false);
  }, [closeDrawer, open, pathname]);

  useEffect(() => {
    if (!open || typeof window.matchMedia !== "function") return;
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktopQuery.matches) closeDrawer(false);
    };
    closeOnDesktop();
    if (typeof desktopQuery.addEventListener === "function") {
      desktopQuery.addEventListener("change", closeOnDesktop);
      return () => desktopQuery.removeEventListener("change", closeOnDesktop);
    }
    if (typeof desktopQuery.addListener === "function") {
      desktopQuery.addListener(closeOnDesktop);
      return () => desktopQuery.removeListener(closeOnDesktop);
    }
    return undefined;
  }, [closeDrawer, open]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    const focusableSelector =
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = panel?.querySelector<HTMLElement>(focusableSelector);
    focusable?.focus();

    lockedOverflowRef.current = {
      body: document.body.style.overflow,
      html: document.documentElement.style.overflow,
    };
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    for (const child of Array.from(document.body.children)) {
      if (child === overlay || child === panel) continue;
      if (child instanceof HTMLElement && !child.hasAttribute("inert")) {
        child.setAttribute("inert", "");
        inertElementsRef.current.push(child);
      }
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer(true);
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      releaseBackgroundLock();
    };
  }, [closeDrawer, open, releaseBackgroundLock]);

  async function handleSignOut() {
    const succeeded = await onSignOut();
    if (succeeded) closeDrawer(false);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    suppressClickRef.current = false;
    swipeStartRef.current = { x: event.clientX, y: event.clientY };
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (deltaX <= -60 && Math.abs(deltaX) > Math.abs(deltaY)) {
      suppressClickRef.current = true;
      closeDrawer(true);
    }
  }

  function handleClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const show = open || rendered;
  useEffect(() => {
    if (!show) return;
    setUpdateNoticeOverlayOpen("personal-drawer", true);
    return () => setUpdateNoticeOverlayOpen("personal-drawer", false);
  }, [show]);
  const portalTarget = typeof document !== "undefined" ? document.body : null;
  if (!show || !portalTarget) return null;

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className={cn(
          "pdrawer-backdrop fixed inset-0 z-40 bg-black/60 lg:hidden",
          exiting && "pdrawer-backdrop-exit",
        )}
        data-testid="personal-drawer-overlay"
        onClick={() => closeDrawer(true)}
        ref={overlayRef}
      />
      <div
        aria-hidden={exiting ? "true" : undefined}
        aria-label="Menu de navegação"
        aria-modal={exiting ? undefined : "true"}
        className={cn(
          "pdrawer-panel fixed inset-y-0 left-0 z-50 flex h-dvh w-[304px] max-w-[calc(100vw-4rem)] touch-pan-y flex-col overflow-hidden border-r border-border bg-surface lg:hidden",
          exiting && "pdrawer-panel-exit pointer-events-none",
        )}
        data-testid="personal-drawer"
        id="personal-mobile-drawer"
        onClickCapture={handleClickCapture}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        ref={panelRef}
        role="dialog"
      >
        <div
          className="flex h-[calc(56px+env(safe-area-inset-top,0px))] shrink-0 items-center justify-between gap-3 border-b border-border pl-2.5 pr-4 pt-[env(safe-area-inset-top,0px)]"
          data-testid="personal-drawer-header"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-12 w-[97px] shrink-0 items-center justify-center rounded-[8px] bg-black p-1.5"
            data-testid="personal-drawer-logo"
          >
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
          <button
            aria-label="Fechar menu de navegação"
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-full text-ink-primary transition-colors hover:bg-hover",
              focus,
            )}
            onClick={() => closeDrawer(true)}
            type="button"
          >
            <IconX aria-hidden="true" size={24} stroke={2} />
          </button>
        </div>

        <nav
          aria-label="Navegação do menu"
          className="personal-sidebar-scroll flex min-h-0 flex-1 touch-pan-y flex-col gap-4 overflow-y-auto px-4 py-4"
        >
          {drawerGroups.map((group) => (
            <section key={group.label}>
              <h2 className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-tertiary">
                {group.label}
              </h2>
              <ul className="mt-1.5 space-y-1">
                {group.items.map((item) => {
                  if ("href" in item) {
                    const Icon = item.icon;
                    const active =
                      pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.label}>
                        <Link
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-lg px-2 text-[14px] font-semibold transition-colors",
                            focus,
                            active
                              ? "bg-hover text-ink-brand"
                              : "text-ink-secondary hover:bg-hover hover:text-ink-primary",
                          )}
                          href={item.href}
                          onClick={() => closeDrawer(false)}
                        >
                          <Icon aria-hidden="true" size={24} stroke={1.8} />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  }
                  const Icon = item.icon;
                  return (
                    <li key={item.label}>
                      <div
                        aria-disabled="true"
                        className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-[14px] font-semibold text-ink-tertiary"
                      >
                        <Icon aria-hidden="true" size={24} stroke={1.8} />
                        <span className="min-w-0 flex-1">{item.label}</span>
                        <span className="inline-flex h-[18px] w-[68px] shrink-0 items-center justify-center rounded-full border border-border px-1.5 text-[9px] font-semibold uppercase leading-none tracking-wide text-ink-tertiary">
                          Planejado
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border px-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] pt-4">
          <div className="flex min-h-16 min-w-0 items-center gap-3 rounded-xl border border-border-muted bg-page p-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-brand-400/25 bg-brand-400/10 text-xs font-bold text-ink-brand"
            >
              {getInitials(identity.name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold text-ink-primary">
                {identity.name}
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink-secondary">
                {identity.email}
              </span>
            </span>
          </div>
          <button
            className={cn(
              "mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-[14px] font-semibold text-ink-primary transition-colors hover:bg-hover disabled:opacity-60",
              focus,
            )}
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            type="button"
          >
            <IconLogout aria-hidden="true" size={20} stroke={2} />
            {signingOut ? "Saindo…" : "Sair"}
          </button>
          {signOutError ? (
            <p className="mt-1 text-sm text-danger-text" role="alert">
              {signOutError}
            </p>
          ) : null}
        </div>
      </div>
    </>,
    portalTarget,
  );
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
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
