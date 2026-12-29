"use client";

import { IconMenu2 } from "@tabler/icons-react";
import Link from "next/link";
import type { RefObject } from "react";
import { PersonalAccountMenu } from "@/components/app/personal-account-menu";
import type { AuthenticatedPersonal } from "@/lib/auth/personal-access";
import { cn } from "@/lib/utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function PersonalMobileTopbar({
  drawerId,
  drawerOpen,
  identity,
  menuButtonRef,
  onOpenDrawer,
  onSignOut,
  signOutError,
  signingOut,
}: {
  drawerId: string;
  drawerOpen: boolean;
  identity: AuthenticatedPersonal;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenDrawer: () => void;
  onSignOut: () => Promise<boolean>;
  signOutError: string;
  signingOut: boolean;
}) {
  return (
    <div
      className="ptopbar flex items-center justify-between gap-1.5 lg:hidden"
      data-testid="personal-mobile-topbar"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          aria-controls={drawerId}
          aria-expanded={drawerOpen}
          aria-haspopup="dialog"
          aria-label="Abrir menu de navegação"
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full text-ink-primary transition-colors hover:bg-hover",
            focus,
          )}
          onClick={onOpenDrawer}
          ref={menuButtonRef}
          type="button"
        >
          <IconMenu2 aria-hidden="true" size={24} stroke={2} />
        </button>
        <Link
          aria-label="Sulco FitApp"
          className={cn(
            "flex min-h-11 shrink-0 items-center rounded-lg transition-opacity hover:opacity-90",
            focus,
          )}
          href="/personal"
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
        </Link>
      </div>
      <PersonalAccountMenu
        identity={identity}
        onSignOut={onSignOut}
        signOutError={signOutError}
        signingOut={signingOut}
        variant="mobile"
      />
    </div>
  );
}
