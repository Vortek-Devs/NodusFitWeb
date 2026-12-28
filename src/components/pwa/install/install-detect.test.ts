import { describe, expect, it, vi } from "vitest";
import {
  canOfferInstall,
  detectInstallPlatform,
  isInAppBrowser,
  isStandaloneDisplay,
} from "./install-detect";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPADOS_MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("detectInstallPlatform", () => {
  it("recognizes iPhone and iPad", () => {
    expect(detectInstallPlatform({ userAgent: IPHONE_UA })).toBe("ios");
    expect(detectInstallPlatform({ userAgent: IPAD_UA })).toBe("ios");
  });

  it("recognizes an iPad that identifies itself as a Mac by the touch screen", () => {
    expect(
      detectInstallPlatform({
        userAgent: IPADOS_MAC_UA,
        platform: "MacIntel",
        maxTouchPoints: 5,
      }),
    ).toBe("ios");
    // Mac de verdade (sem toque) não é iPad.
    expect(
      detectInstallPlatform({
        userAgent: IPADOS_MAC_UA,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe("other");
  });

  it("recognizes Android phones and tablets", () => {
    expect(detectInstallPlatform({ userAgent: ANDROID_UA })).toBe("android");
    expect(detectInstallPlatform({ userAgent: ANDROID_TABLET_UA })).toBe("android");
  });

  it("treats desktops as other", () => {
    expect(detectInstallPlatform({ userAgent: WINDOWS_UA, platform: "Win32" })).toBe(
      "other",
    );
    expect(detectInstallPlatform({ userAgent: MAC_UA, platform: "MacIntel" })).toBe(
      "other",
    );
  });
});

describe("isInAppBrowser", () => {
  it("detects WhatsApp, Instagram, Facebook, WebView and similar shells", () => {
    expect(isInAppBrowser(`${ANDROID_UA} WhatsApp/2.24.25.79 A`)).toBe(true);
    expect(isInAppBrowser(`${IPHONE_UA} Instagram 340.0.0.0`)).toBe(true);
    expect(isInAppBrowser(`${ANDROID_UA} [FBAN/FB4A;FBAV/480.0.0.0]`)).toBe(true);
    expect(isInAppBrowser(`${ANDROID_UA}; wv)`)).toBe(true);
    expect(isInAppBrowser(`${IPHONE_UA} Line/14.6.0`)).toBe(true);
  });

  it("detects X/Twitter (Android and iOS) and Threads", () => {
    // UA do WebView do X no Android (sem "; wv)" para provar que o token basta).
    expect(isInAppBrowser(`${ANDROID_UA} TwitterAndroid/12.46.1-prod.01`)).toBe(true);
    expect(isInAppBrowser(`${IPHONE_UA} Twitter for iPhone/10.63.1`)).toBe(true);
    expect(isInAppBrowser(`${IPAD_UA} Twitter for iPad/10.63.1`)).toBe(true);
    // Threads usa o codinome "Barcelona" no UA.
    expect(isInAppBrowser(`${ANDROID_UA} Barcelona 437.0.0.36.79`)).toBe(true);
    expect(isInAppBrowser(`${IPHONE_UA} Barcelona/437.0.0.36.79`)).toBe(true);
  });

  it("does not flag regular mobile or desktop browsers", () => {
    expect(isInAppBrowser(ANDROID_UA)).toBe(false);
    expect(isInAppBrowser(IPHONE_UA)).toBe(false);
    expect(isInAppBrowser(WINDOWS_UA)).toBe(false);
  });
});

describe("isStandaloneDisplay and canOfferInstall", () => {
  it("detects standalone by display-mode or navigator.standalone (iOS)", () => {
    const standalone = vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)",
    }));
    expect(isStandaloneDisplay(standalone, undefined)).toBe(true);
    expect(
      isStandaloneDisplay(
        vi.fn(() => ({ matches: false })),
        true,
      ),
    ).toBe(true);
    expect(
      isStandaloneDisplay(
        vi.fn(() => ({ matches: false })),
        false,
      ),
    ).toBe(false);
    expect(isStandaloneDisplay(undefined, undefined)).toBe(false);
  });

  it("only offers the install button on mobile/tablet outside the app", () => {
    expect(canOfferInstall("android", false, false)).toBe(true);
    expect(canOfferInstall("ios", false, false)).toBe(true);
    expect(canOfferInstall("other", false, false)).toBe(false);
    expect(canOfferInstall("android", true, false)).toBe(false);
    expect(canOfferInstall("ios", false, true)).toBe(false);
  });
});
