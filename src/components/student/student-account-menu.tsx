"use client";

import { IconLogout, IconUserCircle, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fetchStudentAccountMe } from "@/features/student/student-account-api";
import { navigateToAccess } from "@/features/student/student-navigation";
import { NodusApiError } from "@/lib/api/nodus-api-client";
import { authClient } from "@/lib/auth-client";
import type { MeResponse } from "@/lib/contracts/nodus-api";

export interface StudentAccountIdentity {
  name: string;
  email: string;
}

type MenuView = "menu" | "profile";

type ProfileState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; me: MeResponse }
  | { status: "error"; kind: "session-expired" | "other" };

const ROLE_LABELS = {
  PERSONAL: "Personal",
  ALUNO: "Aluno",
  ADMIN: "Administrador",
} as const;

function displayValue(value: string | null | undefined): string {
  return value?.trim() || "Não informado";
}

function getInitials(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "?";
}

function AccountField({ label, value }: { label: string; value: string }) {
  return (
    <div className="student-account-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Avatar 44×44 + folha da conta do Aluno (Perfil somente leitura e Sair). */
export function StudentAccountMenu({ identity }: { identity: StudentAccountIdentity }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<MenuView>("menu");
  const [profile, setProfile] = useState<ProfileState>({ status: "idle" });
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const profileRequestRef = useRef<AbortController | null>(null);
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
      profileRequestRef.current?.abort();
      profileRequestRef.current = null;
      setSigningOut(false);
      setSignOutError("");
      setView("menu");
      releaseBackgroundLock();
      setOpen(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [releaseBackgroundLock],
  );

  const loadProfile = useCallback(() => {
    profileRequestRef.current?.abort();
    const controller = new AbortController();
    profileRequestRef.current = controller;
    setProfile({ status: "loading" });
    fetchStudentAccountMe(controller.signal).then(
      (me) => {
        if (!controller.signal.aborted) setProfile({ status: "ready", me });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const kind =
          error instanceof NodusApiError &&
          (error.status === 401 || error.code === "SESSION_REQUIRED")
            ? "session-expired"
            : "other";
        setProfile({ status: "error", kind });
      },
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const focusableSelector =
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

    lockedOverflowRef.current = {
      body: document.body.style.overflow,
      html: document.documentElement.style.overflow,
    };
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const layer = layerRef.current;
    for (const child of Array.from(document.body.children)) {
      if (child === layer) continue;
      if (child instanceof HTMLElement && !child.hasAttribute("inert")) {
        child.setAttribute("inert", "");
        inertElementsRef.current.push(child);
      }
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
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
  }, [closeMenu, open, releaseBackgroundLock]);

  // Mantém o foco dentro do diálogo ao abrir e ao trocar menu ↔ perfil
  // (o botão focado anterior é desmontado; o foco iria para o body).
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel || panel.dataset.studentView !== view) return;
    const focusableSelector =
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
    panel.querySelector<HTMLElement>(focusableSelector)?.focus();
  }, [open, view]);

  // Ao cruzar para desktop (≥lg / 1024px) com a folha aberta, a casca móvel fica
  // lg:hidden e o fallback desktop aparece: fecha o portal, libera inert/scroll lock
  // e NÃO devolve o foco ao gatilho, que está oculto nesse viewport.
  useEffect(() => {
    if (!open || typeof window.matchMedia !== "function") return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    function onDesktopChange() {
      if (desktop.matches) closeMenu(false);
    }
    onDesktopChange();
    desktop.addEventListener?.("change", onDesktopChange);
    return () => desktop.removeEventListener?.("change", onDesktopChange);
  }, [closeMenu, open]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await authClient.signOut();
      if (error) {
        setSignOutError("Não foi possível sair. Tente novamente.");
        setSigningOut(false);
        return;
      }
      closeMenu(false);
      navigateToAccess();
    } catch {
      setSignOutError("Não foi possível sair. Tente novamente.");
      setSigningOut(false);
    }
  }

  const portalTarget = typeof document !== "undefined" ? document.body : null;

  return (
    <div className="student-account">
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Abrir menu da conta de ${identity.name}`}
        className="student-account-trigger"
        onClick={() => {
          if (open) {
            closeMenu(true);
          } else {
            setView("menu");
            setSignOutError("");
            setOpen(true);
          }
        }}
        ref={triggerRef}
        type="button"
      >
        <span aria-hidden="true">{getInitials(identity.name)}</span>
      </button>

      {open && portalTarget
        ? createPortal(
            <div className="student-theme student-account-layer" ref={layerRef}>
              <div
                aria-hidden="true"
                className="student-account-overlay"
                data-testid="student-account-overlay"
                onClick={() => closeMenu(true)}
              />
              <div
                aria-label="Menu da conta"
                aria-modal="true"
                className="student-account-panel"
                data-student-view={view}
                id={panelId}
                ref={panelRef}
                role="dialog"
              >
                {view === "menu" ? (
                  <>
                    <div className="student-account-top">
                      <div className="student-account-identity">
                        <p className="student-account-name">
                          {displayValue(identity.name)}
                        </p>
                        <p className="student-account-email">
                          {displayValue(identity.email)}
                        </p>
                      </div>
                      <button
                        aria-label="Fechar menu da conta"
                        className="student-account-close"
                        onClick={() => closeMenu(true)}
                        type="button"
                      >
                        <IconX aria-hidden="true" size={18} stroke={2} />
                        Fechar
                      </button>
                    </div>
                    <button
                      className="student-account-item"
                      onClick={() => {
                        setView("profile");
                        loadProfile();
                      }}
                      type="button"
                    >
                      <IconUserCircle aria-hidden="true" size={18} stroke={2} />
                      Perfil
                    </button>
                    <button
                      className="student-account-item student-account-signout"
                      disabled={signingOut}
                      onClick={() => void handleSignOut()}
                      type="button"
                    >
                      <IconLogout aria-hidden="true" size={18} stroke={2} />
                      {signingOut ? "Saindo…" : "Sair"}
                    </button>
                    {signOutError ? (
                      <p className="student-account-error" role="alert">
                        {signOutError}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div className="student-account-top">
                      <button
                        className="student-account-back"
                        onClick={() => setView("menu")}
                        type="button"
                      >
                        Voltar
                      </button>
                      <button
                        aria-label="Fechar menu da conta"
                        className="student-account-close"
                        onClick={() => closeMenu(true)}
                        type="button"
                      >
                        <IconX aria-hidden="true" size={18} stroke={2} />
                        Fechar
                      </button>
                    </div>
                    <h2 className="student-account-heading">Perfil</h2>
                    {profile.status === "loading" || profile.status === "idle" ? (
                      <p className="student-account-hint" role="status">
                        Carregando perfil...
                      </p>
                    ) : null}
                    {profile.status === "error" && profile.kind === "session-expired" ? (
                      <div className="student-account-error-box" role="alert">
                        <p>Sua sessão expirou. Entre novamente.</p>
                        <a href="/acesso?perfil=aluno">Entrar novamente</a>
                      </div>
                    ) : null}
                    {profile.status === "error" && profile.kind === "other" ? (
                      <div className="student-account-error-box" role="alert">
                        <p>Não foi possível carregar seu perfil.</p>
                        <button
                          className="student-account-item"
                          onClick={loadProfile}
                          type="button"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    ) : null}
                    {profile.status === "ready" ? (
                      <dl className="student-account-fields">
                        <AccountField
                          label="Nome"
                          value={displayValue(profile.me.user.name)}
                        />
                        <AccountField
                          label="E-mail"
                          value={displayValue(profile.me.user.email)}
                        />
                        <AccountField
                          label="Papel"
                          value={ROLE_LABELS[profile.me.user.role]}
                        />
                        <AccountField
                          label="Situação da conta"
                          value={
                            profile.me.user.isBanned
                              ? "Bloqueada"
                              : profile.me.user.isActive
                                ? "Ativa"
                                : "Inativa"
                          }
                        />
                        <AccountField
                          label="Verificação do e-mail"
                          value={
                            profile.me.user.emailVerified
                              ? "Verificado"
                              : "Pendente de verificação"
                          }
                        />
                        {profile.me.studentProfile ? (
                          <>
                            <AccountField
                              label="Situação do vínculo"
                              value={
                                profile.me.studentProfile.status === "ACTIVE"
                                  ? "Ativo"
                                  : "Inativo"
                              }
                            />
                            <AccountField
                              label="Telefone"
                              value={displayValue(profile.me.studentProfile.telefone)}
                            />
                            <AccountField
                              label="Nascimento"
                              value={displayValue(profile.me.studentProfile.birthDate)}
                            />
                          </>
                        ) : null}
                      </dl>
                    ) : null}
                  </>
                )}
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </div>
  );
}
