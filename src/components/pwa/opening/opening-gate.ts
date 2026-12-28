// Porteiro de navegação enquanto a abertura do PWA está tocando.
// O SessionCompletion de /acesso continua decidindo o destino (/student, /onboarding
// ou /personal); quando há sessão ativa, a ida para o destino espera a abertura acabar
// (como no app, que só troca de tela depois da entrada). Sem abertura ativa, navega na hora.
type Navigate = (url: string) => void;

export interface PwaOpeningGate {
  /** Segura a navegação; devolve a função (idempotente) que libera e executa o que ficou pendente. */
  hold(): () => void;
  isHeld(): boolean;
  /** Navega agora ou guarda o último destino para quando a abertura terminar. */
  navigateWhenDone(url: string, navigate: Navigate): void;
}

export function createPwaOpeningGate(): PwaOpeningGate {
  let release: (() => void) | null = null;
  let pending: { url: string; navigate: Navigate } | null = null;

  return {
    hold() {
      let released = false;
      const done = () => {
        if (released) return;
        released = true;
        if (release === done) release = null;
        const next = pending;
        pending = null;
        next?.navigate(next.url);
      };
      release = done;
      return done;
    },
    isHeld() {
      return release !== null;
    },
    navigateWhenDone(url, navigate) {
      if (release) {
        pending = { url, navigate };
        return;
      }
      navigate(url);
    },
  };
}

const sharedGate = createPwaOpeningGate();

export function holdPwaOpeningNavigation(): () => void {
  return sharedGate.hold();
}

export function navigateWhenPwaOpeningDone(url: string, navigate: Navigate): void {
  sharedGate.navigateWhenDone(url, navigate);
}
