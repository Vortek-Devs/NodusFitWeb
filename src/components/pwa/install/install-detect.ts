// Detecção de dispositivo/navegador para o convite "Instalar app" em /acesso.
// Funções puras: recebem os dados do navegador e devolvem o contexto; sem DOM.
export type InstallPlatform = "ios" | "android" | "other";

export interface InstallEnvironment {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

export type MatchMediaLike = (query: string) => { matches: boolean };

const IOS_DEVICE = /iPhone|iPad|iPod/i;
const ANDROID = /Android/i;
// Navegadores internos de apps conhecidos + WebView Android marcada ("; wv)").
// X/Twitter: "TwitterAndroid" (Android) e "Twitter for iPhone/iPad" (iOS).
// Threads: codinome "Barcelona" no UA (ex.: "Barcelona 437.0.0.36.79").
// Telegram (marca só por objeto JS, sem token estável no UA) e Discord (Chrome Custom
// Tabs/Safari view com o UA do navegador comum) não entram por UA.
const IN_APP_BROWSER =
  /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Messenger|MicroMessenger|Line\/|LinkedInApp|Snapchat|TikTok|BytedanceWebview|musical_ly|TwitterAndroid|Twitter for (?:iPhone|iPad)|\bBarcelona[ /]|;\s*wv\)/i;

/**
 * iPhone/iPad/iPod pelo UA. O iPadOS 13+ pode se apresentar como Mac
 * ("Macintosh" / "MacIntel") — nesse caso só é iPad se houver tela de toque.
 */
export function detectInstallPlatform(env: InstallEnvironment): InstallPlatform {
  const userAgent = env.userAgent || "";
  if (IOS_DEVICE.test(userAgent)) return "ios";
  const platform = env.platform ?? "";
  const touchPoints = env.maxTouchPoints ?? 0;
  if ((/Macintosh/i.test(userAgent) || platform === "MacIntel") && touchPoints > 1) {
    return "ios";
  }
  if (ANDROID.test(userAgent)) return "android";
  return "other";
}

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER.test(userAgent || "");
}

/** PWA já aberto como app: display-mode standalone ou navigator.standalone (iOS). */
export function isStandaloneDisplay(
  matchMedia: MatchMediaLike | undefined,
  navigatorStandalone: unknown,
): boolean {
  if (navigatorStandalone === true) return true;
  return Boolean(matchMedia?.("(display-mode: standalone)")?.matches);
}

/** O convite só aparece em celular/tablet (iOS ou Android) e fora do modo app. */
export function canOfferInstall(
  platform: InstallPlatform,
  standalone: boolean,
  installed: boolean,
) {
  return platform !== "other" && !standalone && !installed;
}
