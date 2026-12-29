/** Iniciais para avatares (até duas letras, maiúsculas em pt-BR). */
export function getInitials(name: string | null | undefined, fallback = "SF") {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return fallback;
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");
}
