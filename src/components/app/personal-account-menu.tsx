"use client";

import {
  IconArrowLeft,
  IconChevronDown,
  IconLogout,
  IconSettings,
  IconUserCircle,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { setUpdateNoticeOverlayOpen } from "@/components/pwa/update-notice-overlay";
import { Button } from "@/components/ui/button";
import type { AuthenticatedPersonal } from "@/lib/auth/personal-access";
import { cn } from "@/lib/utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const focusableSelector =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function PersonalAccountMenu({
  identity,
  onSignOut,
  signingOut,
  signOutError,
  variant,
}: {
  identity: AuthenticatedPersonal;
  onSignOut: () => Promise<boolean>;
  signOutError: string;
  signingOut: boolean;
  variant: "desktop" | "mobile";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "settings">("menu");
  const [isRefreshing, startRefresh] = useTransition();
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const lockedOverflowRef = useRef<{ body: string; html: string } | null>(null);
  const inertElementsRef = useRef<HTMLElement[]>([]);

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

  const closeMenu = useCallback(
    (restoreFocus: boolean) => {
      releaseBackgroundLock();
      setOpen(false);
      setView("menu");
      if (restoreFocus) triggerRef.current?.focus();
    },
    [releaseBackgroundLock],
  );

  function openMenu() {
    setView("menu");
    setOpen(true);
  }

  function refreshAccount() {
    startRefresh(() => {
      router.refresh();
    });
  }

  useEffect(() => {
    if (!open) return;
    const overlayId = `personal-account-menu-${panelId}`;
    setUpdateNoticeOverlayOpen(overlayId, true);
    const isMobile = variant === "mobile";
    const panel = panelRef.current;

    if (isMobile) {
      lockedOverflowRef.current = {
        body: document.body.style.overflow,
        html: document.documentElement.style.overflow,
      };
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
      const overlay = overlayRef.current;
      for (const child of Array.from(document.body.children)) {
        if (child === overlay || child === panel) continue;
        if (child instanceof HTMLElement && !child.hasAttribute("inert")) {
          child.setAttribute("inert", "");
          inertElementsRef.current.push(child);
        }
      }
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key !== "Tab" || !panel || !isMobile) return;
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

    function onPointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (panel?.contains(event.target)) return;
      if (triggerRef.current?.contains(event.target)) return;
      if (isMobile) closeMenu(true);
      else setOpen(false);
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      if (isMobile) releaseBackgroundLock();
      setUpdateNoticeOverlayOpen(overlayId, false);
    };
  }, [closeMenu, open, panelId, releaseBackgroundLock, variant]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus the first control when the panel switches between menu and settings
  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
  }, [open, view]);

  async function handleSignOut() {
    const succeeded = await onSignOut();
    if (succeeded) closeMenu(false);
  }

  const isMobile = variant === "mobile";
  const portalTarget = typeof document !== "undefined" ? document.body : null;

  return (
    <div className={cn("relative shrink-0", isMobile && "lg:hidden")}>
      {isMobile ? (
        <button
          aria-controls={panelId}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Abrir menu da conta de ${identity.name}`}
          className={cn(
            "grid size-11 place-items-center rounded-full transition-colors hover:bg-hover",
            focus,
          )}
          onClick={() => {
            if (open) closeMenu(true);
            else openMenu();
          }}
          ref={triggerRef}
          type="button"
        >
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full border border-border bg-elevated text-xs font-extrabold text-ink-brand"
          >
            {getInitials(identity.name)}
          </span>
        </button>
      ) : (
        <button
          aria-controls={panelId}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Menu da conta de ${identity.name}`}
          className={cn(
            "flex min-h-11 max-w-[min(64vw,20rem)] cursor-pointer items-center gap-2 rounded-lg border border-border bg-page px-2 py-1 text-left hover:bg-hover",
            focus,
          )}
          onClick={() => {
            if (open) closeMenu(true);
            else openMenu();
          }}
          ref={triggerRef}
          type="button"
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
          <IconChevronDown
            aria-hidden="true"
            className={cn("shrink-0 transition-transform", open && "rotate-180")}
            size={16}
          />
        </button>
      )}

      {open && isMobile && portalTarget
        ? createPortal(
            <>
              <div
                aria-hidden="true"
                className="fixed inset-0 z-40 bg-black/45"
                data-testid="account-menu-overlay"
                ref={overlayRef}
              />
              <div
                aria-label="Menu da conta"
                aria-modal="true"
                className="fixed right-3 top-[calc(env(safe-area-inset-top,0px)+12px)] z-50 flex max-h-[84dvh] w-[88%] max-w-[360px] flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-surface p-4 shadow-modal"
                id={panelId}
                ref={panelRef}
                role="dialog"
              >
                {view === "menu" ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <AccountHeader identity={identity} mobile />
                      <button
                        aria-label="Fechar menu da conta"
                        className={cn(
                          "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ink-brand hover:bg-hover",
                          focus,
                        )}
                        onClick={() => closeMenu(true)}
                        type="button"
                      >
                        <IconX aria-hidden="true" size={18} stroke={2} />
                        Fechar
                      </button>
                    </div>
                    <MobileMenuItem
                      href="/personal/profile"
                      icon={IconUserCircle}
                      label="Perfil"
                      onClick={() => closeMenu(false)}
                    />
                    <button
                      className={cn(
                        "flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] border border-border-muted bg-elevated px-4 text-[15px] font-extrabold text-ink-primary transition-colors hover:bg-hover",
                        focus,
                      )}
                      onClick={() => setView("settings")}
                      type="button"
                    >
                      <IconSettings aria-hidden="true" size={18} stroke={2} />
                      Configurações
                    </button>
                    <Button
                      className="min-h-[52px] w-full justify-center rounded-[14px] text-[15px] font-extrabold text-ink-brand hover:bg-hover"
                      disabled={signingOut}
                      onClick={() => void handleSignOut()}
                      variant="ghost"
                    >
                      <IconLogout aria-hidden="true" size={18} stroke={2} />
                      {signingOut ? "Saindo…" : "Sair"}
                    </Button>
                    {signOutError ? (
                      <p className="text-sm text-danger-text" role="alert">
                        {signOutError}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ink-brand hover:bg-hover",
                          focus,
                        )}
                        onClick={() => setView("menu")}
                        type="button"
                      >
                        <IconArrowLeft aria-hidden="true" size={18} stroke={2} />
                        Voltar
                      </button>
                      <button
                        aria-label="Fechar menu da conta"
                        className={cn(
                          "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ink-brand hover:bg-hover",
                          focus,
                        )}
                        onClick={() => closeMenu(true)}
                        type="button"
                      >
                        <IconX aria-hidden="true" size={18} stroke={2} />
                        Fechar
                      </button>
                    </div>
                    <h2 className="text-[19px] font-extrabold leading-6 text-ink-primary">
                      Configurações
                    </h2>
                    <p className="text-sm leading-5 text-ink-secondary">
                      Consulte novamente os dados canônicos da conta.
                    </p>
                    <Button
                      className="min-h-[52px] w-full justify-center rounded-[14px] text-[15px] font-extrabold"
                      disabled={isRefreshing}
                      onClick={refreshAccount}
                      type="button"
                    >
                      {isRefreshing ? "Atualizando…" : "Atualizar dados da conta"}
                    </Button>
                  </>
                )}
              </div>
            </>,
            portalTarget,
          )
        : null}

      {open && !isMobile ? (
        <div
          aria-label="Menu da conta"
          aria-modal="false"
          className="absolute right-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-elevated p-2 shadow-lg"
          id={panelId}
          ref={panelRef}
          role="dialog"
        >
          <div className="border-b border-border px-3 pb-2">
            <p className="text-xs font-semibold text-ink-secondary">Conta do personal</p>
            <p className="mt-1 truncate text-sm font-semibold text-ink-primary">
              {identity.name}
            </p>
            <p className="truncate text-xs text-ink-secondary">{identity.email}</p>
          </div>
          <Link
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-ink-primary hover:bg-hover",
              focus,
            )}
            href="/personal/profile"
            onClick={() => closeMenu(false)}
          >
            <IconUserCircle aria-hidden="true" size={18} />
            Ver perfil
          </Link>
          <Button
            className="w-full justify-start text-danger-text hover:bg-danger-bg"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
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
      ) : null}
    </div>
  );
}

function AccountHeader({
  identity,
  mobile = false,
}: {
  identity: AuthenticatedPersonal;
  mobile?: boolean;
}) {
  if (mobile) {
    return (
      <div className="min-w-0 flex-1 space-y-1">
        <p className="break-words text-[19px] font-extrabold leading-6 text-ink-primary">
          {identity.name || "Não informado"}
        </p>
        <p className="break-all text-sm leading-5 text-ink-secondary">
          {identity.email || "Não informado"}
        </p>
      </div>
    );
  }
  return null;
}

function MobileMenuItem({
  href,
  icon: Icon,
  label,
  onClick,
}: {
  href: string;
  icon: typeof IconUserCircle;
  label: string;
  onClick: () => void;
}) {
  return (
    <Link
      className={cn(
        "flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] border border-border-muted bg-elevated px-4 text-[15px] font-extrabold text-ink-primary transition-colors hover:bg-hover",
        focus,
      )}
      href={href}
      onClick={onClick}
    >
      <Icon aria-hidden="true" size={18} stroke={2} />
      {label}
    </Link>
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
