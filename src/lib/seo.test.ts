import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const FALLBACK_SITE_URL = "https://sulcofitapp.vercel.app";
const OG_IMAGE_PATH = "/opengraph-image.png";
const OG_IMAGE_ALT = "Sulco FitApp - plataforma para personal trainers";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("SEO metadata", () => {
  it("falls back to the production domain when NEXT_PUBLIC_SITE_URL is absent", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.resetModules();
    const { siteConfig, absoluteUrl, openGraphImage, createPublicPageMetadata } =
      await import("./seo");

    expect(siteConfig.url).toBe(FALLBACK_SITE_URL);
    expect(absoluteUrl(OG_IMAGE_PATH)).toBe(`${FALLBACK_SITE_URL}${OG_IMAGE_PATH}`);
    expect(openGraphImage.url).toBe(`${FALLBACK_SITE_URL}${OG_IMAGE_PATH}`);

    const metadata = createPublicPageMetadata({
      title: "Sulco FitApp | Contato",
      description: "Fale com o time Sulco FitApp.",
      path: "/contato",
    });
    expect(metadata.openGraph).toMatchObject({
      images: [
        {
          url: `${FALLBACK_SITE_URL}${OG_IMAGE_PATH}`,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: OG_IMAGE_ALT,
        },
      ],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: [
        {
          url: `${FALLBACK_SITE_URL}${OG_IMAGE_PATH}`,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: OG_IMAGE_ALT,
        },
      ],
    });
  });

  it("respects a custom NEXT_PUBLIC_SITE_URL override", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://custom.example.test");
    vi.resetModules();
    const { siteConfig, absoluteUrl, openGraphImage, createPublicPageMetadata } =
      await import("./seo");

    expect(siteConfig.url).toBe("https://custom.example.test");
    expect(absoluteUrl(OG_IMAGE_PATH)).toBe(
      `https://custom.example.test${OG_IMAGE_PATH}`,
    );
    expect(openGraphImage.url).toBe(`https://custom.example.test${OG_IMAGE_PATH}`);
    const metadata = createPublicPageMetadata({
      title: "Sulco FitApp | Termos",
      description: "Termos de uso.",
      path: "/termos",
    });
    expect(metadata.openGraph).toMatchObject({
      images: [{ url: `https://custom.example.test${OG_IMAGE_PATH}` }],
    });
    expect(metadata.twitter).toMatchObject({
      images: [{ url: `https://custom.example.test${OG_IMAGE_PATH}` }],
    });
  });

  it("uses the authorized opengraph-image.png asset with real dimensions and alt file text", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.resetModules();
    const { absoluteUrl, openGraphImage, siteConfig } = await import("./seo");
    const alt = readFileSync(
      new URL("../app/opengraph-image.alt.txt", import.meta.url),
      "utf8",
    ).trim();

    expect(openGraphImage).toEqual({
      url: absoluteUrl(OG_IMAGE_PATH),
      width: 1200,
      height: 630,
      type: "image/png",
      alt,
    });
    expect(openGraphImage.url).toBe(`${siteConfig.url}${OG_IMAGE_PATH}`);
    expect(openGraphImage.alt).toBe(OG_IMAGE_ALT);
  });

  it("propagates canonical Open Graph and Twitter metadata to public pages", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.resetModules();
    const { createPublicPageMetadata, openGraphImage } = await import("./seo");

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
