// Captura antecipada do evento beforeinstallprompt (script inline no layout) e estado
// do convite de instalação lido pelo React. O evento só pode ser usado uma vez:
// `consumeInstallPrompt` já o retira do estado antes de abrir o prompt nativo.
export const PWA_INSTALL_GLOBAL = "__sulcoPwaInstall";
/** Rotas em que o convite "Instalar app" existe: o acesso desktop e o acesso do PWA. */
export const PWA_INSTALL_PATHNAMES = ["/acesso", "/acesso-pwa"] as const;
const PWA_INSTALL_PATH_CHECK = PWA_INSTALL_PATHNAMES.map(
  (pathname) => `p===${JSON.stringify(pathname)}`,
).join("||");

export interface BeforeInstallPromptEventLike {
  prompt(): Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed"; platform?: string }>;
}

export interface InstallPromptState {
  readonly hasPrompt: boolean;
  readonly installed: boolean;
}

interface InstallPromptGlobal {
  prompt: BeforeInstallPromptEventLike | null;
  installed: boolean;
  listeners: Array<(state: InstallPromptState) => void>;
}

type InstallWindow = Window & { [PWA_INSTALL_GLOBAL]?: InstallPromptGlobal };

function getInstallGlobal(): InstallPromptGlobal | null {
  if (typeof window === "undefined") return null;
  return (window as InstallWindow)[PWA_INSTALL_GLOBAL] ?? null;
}

function ensureInstallGlobal(): InstallPromptGlobal | null {
  if (typeof window === "undefined") return null;
  const holder = window as InstallWindow;
  if (!holder[PWA_INSTALL_GLOBAL]) {
    holder[PWA_INSTALL_GLOBAL] = { prompt: null, installed: false, listeners: [] };
  }
  return holder[PWA_INSTALL_GLOBAL];
}

function snapshot(store: InstallPromptGlobal): InstallPromptState {
  return { hasPrompt: Boolean(store.prompt), installed: Boolean(store.installed) };
}

function notify(store: InstallPromptGlobal) {
  const next = snapshot(store);
  for (const listener of [...store.listeners]) {
    try {
      listener(next);
    } catch {
      // Um assinante com defeito não pode derrubar os outros.
    }
  }
}

export function readInstallPromptState(): InstallPromptState {
  const store = getInstallGlobal();
  return store ? snapshot(store) : { hasPrompt: false, installed: false };
}

export function captureInstallPrompt(event: BeforeInstallPromptEventLike): void {
  const store = ensureInstallGlobal();
  if (!store || store.installed) return;
  store.prompt = event;
  notify(store);
}

/** Retira o evento do estado (uso único) e avisa os assinantes. */
export function consumeInstallPrompt(): BeforeInstallPromptEventLike | null {
  const store = getInstallGlobal();
  if (!store?.prompt) return null;
  const event = store.prompt;
  store.prompt = null;
  notify(store);
  return event;
}

export function markPwaInstalled(): void {
  const store = ensureInstallGlobal();
  if (!store) return;
  const changed = !store.installed || store.prompt !== null;
  store.prompt = null;
  store.installed = true;
  if (changed) notify(store);
}

export function subscribeInstallPrompt(
  listener: (state: InstallPromptState) => void,
): () => void {
  const store = ensureInstallGlobal();
  if (!store) return () => {};
  store.listeners.push(listener);
  return () => {
    const index = store.listeners.indexOf(listener);
    if (index >= 0) store.listeners.splice(index, 1);
  };
}

/**
 * Script inline do layout (início do <body>, antes do React montar): em /acesso e
 * /acesso-pwa, guarda o beforeinstallprompt sem abrir o prompt do navegador e escuta
 * appinstalled. Em outras rotas não faz nada para não interferir no convite nativo do
 * navegador. A rota é conferida de novo no instante do evento: quem abriu em uma das
 * rotas de acesso e navegou por dentro para outra página deixa de suprimir/guardar o
 * convite; appinstalled continua valendo em qualquer rota.
 */
export const PWA_INSTALL_CAPTURE_SCRIPT = `(function(){try{var w=window;var key="${PWA_INSTALL_GLOBAL}";function isAccess(){var p=location.pathname.replace(/\\/+$/,"");return ${PWA_INSTALL_PATH_CHECK}}if(!isAccess())return;var s=w[key]||(w[key]={prompt:null,installed:false,listeners:[]});function notify(){var st={hasPrompt:!!s.prompt,installed:!!s.installed};for(var i=0;i<s.listeners.length;i++){try{s.listeners[i](st)}catch(e){}}}w.addEventListener("beforeinstallprompt",function(e){if(!isAccess())return;e.preventDefault();if(s.installed)return;s.prompt=e;notify()});w.addEventListener("appinstalled",function(){s.prompt=null;s.installed=true;notify()})}catch(e){}})();`;
