import { describe, expect, it } from "vitest";
import { siteConfig } from "@/lib/seo";
import manifest from "./manifest";

describe("web app manifest", () => {
  it("keeps the stable identity and opens the installed PWA on the access screen", () => {
    const result = manifest();

    // id "/" preserva o id efetivo anterior (derivado de start_url "/") em https://<origem>/.
    expect(result.id).toBe("/");
    expect(result.start_url).toBe("/acesso");
    expect(result.scope).toBe("/");
    expect(result.display).toBe("standalone");
    expect(result.lang).toBe("pt-BR");
  });

  it("keeps name, colors and the approved PWA icons unchanged", () => {
    const result = manifest();

    expect(result.name).toBe(siteConfig.name);
    expect(result.short_name).toBe("Sulco FitApp");
    expect(result.description).toBe(siteConfig.description);
    expect(result.background_color).toBe("#000000");
    expect(result.theme_color).toBe("#000000");
    expect(result.icons).toEqual([
      {
        src: "/brand/pwa-icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/pwa-icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/pwa-maskable-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);
  });
});
