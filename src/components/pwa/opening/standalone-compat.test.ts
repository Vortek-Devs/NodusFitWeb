import { createContext, Script } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import {
  buildPwaStandaloneCompatScript,
  normalizeCompatPathname,
  PWA_ACCESS_PATHNAME,
  standaloneCompatTarget,
} from "./standalone-compat";

describe("standaloneCompatTarget", () => {
  it("sends standalone /acesso and / to /acesso-pwa preserving the query string", () => {
    expect(
      standaloneCompatTarget({
        pathname: "/acesso",
        search: "?perfil=aluno&token=Abc_1&emailVerificado=1",
        standalone: true,
      }),
    ).toBe("/acesso-pwa?perfil=aluno&token=Abc_1&emailVerificado=1");
    expect(
      standaloneCompatTarget({
        pathname: "/acesso/",
        search: "?erro=acesso-negado&perfil=personal",
        standalone: true,
      }),
    ).toBe("/acesso-pwa?erro=acesso-negado&perfil=personal");
    expect(
      standaloneCompatTarget({
        pathname: "/",
        search: "?error=signup_disabled&oauthFluxo=signup&perfil=personal",
        standalone: true,
      }),
    ).toBe("/acesso-pwa?error=signup_disabled&oauthFluxo=signup&perfil=personal");
  });

  it("drops the landing hash on / and keeps the access hash on /acesso", () => {
    expect(
      standaloneCompatTarget({
        pathname: "/",
        search: "?utm=1",
        hash: "#produto",
        standalone: true,
      }),
    ).toBe("/acesso-pwa?utm=1");
    expect(
      standaloneCompatTarget({
        pathname: "/acesso",
        search: "?perfil=aluno",
        hash: "#convite",
        standalone: true,
      }),
    ).toBe("/acesso-pwa?perfil=aluno#convite");
  });

  it("never redirects the common browser", () => {
    for (const pathname of ["/", "/acesso", "/acesso/", "/acesso-pwa", "/personal"]) {
      expect(
        standaloneCompatTarget({ pathname, search: "?perfil=aluno", standalone: false }),
      ).toBeNull();
    }
  });

  it("never redirects /acesso-pwa or any other route, so there is no loop", () => {
    for (const pathname of [
      PWA_ACCESS_PATHNAME,
      `${PWA_ACCESS_PATHNAME}/`,
      "/personal",
      "/student",
      "/recuperar-senha",
    ]) {
      expect(
        standaloneCompatTarget({ pathname, search: "?perfil=aluno", standalone: true }),
      ).toBeNull();
    }
    const first = standaloneCompatTarget({
      pathname: "/",
      search: "?perfil=aluno",
      standalone: true,
    });
    expect(first).toBe("/acesso-pwa?perfil=aluno");
    expect(
      standaloneCompatTarget({
        pathname: first?.split("?")[0] ?? "",
        search: "?perfil=aluno",
        standalone: true,
      }),
    ).toBeNull();
  });

  it("normalizes trailing slashes and empty pathname", () => {
    expect(normalizeCompatPathname("/acesso///")).toBe("/acesso");
    expect(normalizeCompatPathname("")).toBe("/");
    expect(normalizeCompatPathname("/")).toBe("/");
  });
});

type RedirectHarness = {
  readonly replaced: string[];
  readonly location: {
    pathname: string;
    search: string;
    hash: string;
    replace: (url: string) => void;
  };
  setRoute: (pathname: string, search?: string, hash?: string) => void;
};

describe("inline standalone compat script", () => {
  const script = buildPwaStandaloneCompatScript();

  function runScript({
    pathname,
    search = "",
    hash = "",
    standalone = true,
    navigatorStandalone = false,
  }: {
    pathname: string;
    search?: string;
    hash?: string;
    standalone?: boolean;
    navigatorStandalone?: boolean;
  }): RedirectHarness {
    const replaced: string[] = [];
    const location = {
      pathname,
      search,
      hash,
      replace: vi.fn((url: string) => {
        replaced.push(url);
      }),
    };
    const fakeWindow = {
      matchMedia: vi.fn((query: string) => ({
        matches: standalone && query === "(display-mode: standalone)",
      })),
      navigator: { standalone: navigatorStandalone },
    };
    new Script(script).runInContext(createContext({ window: fakeWindow, location }));
    return {
      replaced,
      location,
      setRoute(nextPathname, nextSearch = "", nextHash = "") {
        location.pathname = nextPathname;
        location.search = nextSearch;
        location.hash = nextHash;
        new Script(script).runInContext(createContext({ window: fakeWindow, location }));
      },
    };
  }

  it("redirects standalone /acesso and / preserving the whole query string", () => {
    const fromAccess = runScript({
      pathname: "/acesso",
      search: "?perfil=aluno&token=Abc_1&emailVerificado=1&verificacao=pendente",
    });
    expect(fromAccess.replaced).toEqual([
      "/acesso-pwa?perfil=aluno&token=Abc_1&emailVerificado=1&verificacao=pendente",
    ]);
    const fromRoot = runScript({
      pathname: "/",
      search: "?erro=acesso-negado&perfil=personal",
      hash: "#produto",
    });
    expect(fromRoot.replaced).toEqual(["/acesso-pwa?erro=acesso-negado&perfil=personal"]);
  });

  it("also works with iOS navigator.standalone", () => {
    const ios = runScript({
      pathname: "/acesso",
      search: "?perfil=personal",
      standalone: false,
      navigatorStandalone: true,
    });
    expect(ios.replaced).toEqual(["/acesso-pwa?perfil=personal"]);
  });

  it("does nothing in the common browser on /, /acesso and /acesso-pwa", () => {
    for (const pathname of ["/", "/acesso", "/acesso-pwa"]) {
      expect(runScript({ pathname, search: "?x=1", standalone: false }).replaced).toEqual(
        [],
      );
    }
  });

  it("does not redirect /acesso-pwa and cannot loop after following the redirect", () => {
    const direct = runScript({ pathname: "/acesso-pwa", search: "?perfil=aluno" });
    expect(direct.replaced).toEqual([]);

    // Depois de location.replace, o documento novo reavalia o script no destino.
    const after = runScript({ pathname: "/acesso-pwa", search: "?perfil=aluno" });
    expect(after.replaced).toEqual([]);
  });

  it("only redirects each legacy route once (no ping-pong between routes)", () => {
    for (const pathname of ["/", "/acesso"]) {
      const replaced = runScript({ pathname, search: "?perfil=aluno" }).replaced;
      expect(replaced).toHaveLength(1);
      const target = new URL(replaced[0], "https://example.test");
      const second = runScript({
        pathname: target.pathname,
        search: target.search,
        hash: target.hash,
      });
      expect(second.replaced).toEqual([]);
    }
  });
});
