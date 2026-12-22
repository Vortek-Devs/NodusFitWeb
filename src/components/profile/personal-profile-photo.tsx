"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { deleteMyAvatar, uploadMyAvatar } from "@/features/profile/avatar-api";
import {
  optimizeAvatarImage,
  validateAvatarImageInput,
} from "@/lib/images/avatar-image-optimizer";
import { cn } from "@/lib/utils";

const SESSION_REDIRECT = "/acesso?perfil=personal";
const AVATAR_HINT = "JPG, PNG ou WebP até 25 MB. A foto é otimizada automaticamente.";
const FALLBACK_INITIALS = "NF";

type PhotoPhase = "idle" | "preparing" | "uploading" | "removing";

const PENDING_LABELS: Record<Exclude<PhotoPhase, "idle">, string> = {
  preparing: "Preparando imagem…",
  uploading: "Enviando foto…",
  removing: "Removendo…",
};

export interface PersonalProfilePhotoProps {
  image: string | null;
  avatarSource: "NONE" | "GOOGLE" | "CUSTOM";
  name: string;
  onImageChange: (next: {
    image: string | null;
    avatarSource: "NONE" | "CUSTOM";
  }) => void;
}

export function profileInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");
}

export function PersonalProfilePhoto({
  image,
  avatarSource,
  name,
  onImageChange,
}: PersonalProfilePhotoProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<PhotoPhase>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const redirectedToRef = useRef<string | null>(null);

  useEffect(() => {
    if (!redirectTarget) return;
    if (redirectedToRef.current === redirectTarget) return;
    redirectedToRef.current = redirectTarget;
    router.replace(redirectTarget, { scroll: false });
  }, [redirectTarget, router]);

  const busy = phase !== "idle";
  const pendingLabel = phase === "idle" ? null : PENDING_LABELS[phase];
  const showImage = Boolean(image) && failedImage !== image;
  const initials = profileInitials(name) || FALLBACK_INITIALS;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = "";
    if (!file || busy) return;

    setNotice(null);
    setError(null);
    const validationError = validateAvatarImageInput(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setPhase("preparing");
    let optimizedFile: File;
    try {
      const optimized = await optimizeAvatarImage(file);
      optimizedFile = optimized.file;
    } catch (cause) {
      setPhase("idle");
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Não foi possível processar a imagem. Tente novamente.",
      );
      return;
    }

    setPhase("uploading");
    const result = await uploadMyAvatar(optimizedFile);
    setPhase("idle");
    if (!result.ok) {
      if (result.status === 401) {
        setRedirectTarget(SESSION_REDIRECT);
        return;
      }
      setError(result.message);
      return;
    }
    setFailedImage(null);
    onImageChange({
      image: result.data.image,
      avatarSource: result.data.avatarSource,
    });
    setNotice("Foto de perfil atualizada.");
  }

  async function handleRemove() {
    if (busy) return;
    setNotice(null);
    setError(null);
    setPhase("removing");
    const result = await deleteMyAvatar();
    setPhase("idle");
    if (!result.ok) {
      if (result.status === 401) {
        setRedirectTarget(SESSION_REDIRECT);
        return;
      }
      setError(result.message);
      return;
    }
    setFailedImage(null);
    onImageChange({
      image: result.data.image,
      avatarSource: result.data.avatarSource,
    });
    setNotice("Foto de perfil removida.");
  }

  if (redirectTarget) {
    return (
      <p className="text-sm text-ink-secondary" role="status">
        Sessão encerrada. Voltando ao acesso.
      </p>
    );
  }

  return (
    <section
      aria-busy={busy ? "true" : undefined}
      aria-label="Foto de perfil"
      className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-page/40 p-4"
      data-avatar-source={avatarSource}
    >
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-brand-400 text-lg font-bold text-on-brand">
        {showImage && image ? (
          // biome-ignore lint/performance/noImgElement: avatar externo (Google/CDN) não passa pelo pipeline do next/image
          <img
            alt={name.trim() ? `Foto de perfil de ${name.trim()}` : "Foto de perfil"}
            className="size-full object-cover"
            onError={() => setFailedImage(image)}
            referrerPolicy="no-referrer"
            src={image}
          />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className="text-sm font-semibold text-ink-primary">Foto de perfil</p>
          <p className="text-xs leading-5 text-ink-secondary" id="avatar-hint">
            {AVATAR_HINT}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={cn(
              "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-ink-primary transition-colors hover:bg-hover focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring",
              busy && "cursor-not-allowed opacity-50",
            )}
            htmlFor="avatar-file"
          >
            Alterar foto
            <input
              accept="image/jpeg,image/png,image/webp"
              aria-describedby={error ? "avatar-hint avatar-error" : "avatar-hint"}
              className="sr-only"
              disabled={busy}
              id="avatar-file"
              onChange={handleFileChange}
              type="file"
            />
          </label>
          {image ? (
            <button
              aria-describedby="avatar-hint"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-danger/40 bg-surface px-4 text-sm font-semibold text-danger-text transition-colors hover:bg-danger-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
              disabled={busy}
              onClick={handleRemove}
              type="button"
            >
              Remover foto
            </button>
          ) : null}
        </div>
        {pendingLabel ? (
          <p
            aria-live="polite"
            className="text-xs font-medium text-ink-secondary"
            role="status"
          >
            {pendingLabel}
          </p>
        ) : null}
        {notice ? (
          <p
            className="rounded-lg border border-brand-400/40 bg-brand-400/10 px-3 py-2 text-sm font-semibold text-ink-brand"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {error ? (
          <p
            className="rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-semibold text-danger-text"
            id="avatar-error"
            role="alert"
          >
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
