import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { absoluteUrl, createPublicPageMetadata, openGraphImage, siteConfig } from "./seo";

describe("SEO metadata", () => {
  it("uses the authorized opengraph-image.png asset with real dimensions and alt file text", () => {
    const alt = readFileSync(
      new URL("../app/opengraph-image.alt.txt", import.meta.url),
      "utf8",
    ).trim();

    expect(openGraphImage).toEqual({
      url: absoluteUrl("/opengraph-image.png"),
      width: 1200,
      height: 630,
      type: "image/png",
      alt,
    });
    expect(openGraphImage.url).toBe(`${siteConfig.url}/opengraph-image.png`);
    expect(openGraphImage.alt).toBe("Sulco FitApp - plataforma para personal trainers");
  });

  it("propagates the canonical Open Graph and Twitter image to public pages", () => {
    const metadata = createPublicPageMetadata({
      title: "Sulco FitApp | Contato",
      description: "Fale com o time Sulco FitApp.",
      path: "/contato",
    });

    expect(metadata.alternates).toEqual({ canonical: "/contato" });
    expect(metadata.openGraph).toMatchObject({
      title: "Sulco FitApp | Contato",
      description: "Fale com o time Sulco FitApp.",
      url: "/contato",
      images: [openGraphImage],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Sulco FitApp | Contato",
      description: "Fale com o time Sulco FitApp.",
      images: [openGraphImage],
    });
  });
});
