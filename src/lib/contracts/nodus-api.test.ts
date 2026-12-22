import { describe, expect, it } from "vitest";
import {
  isAvatarImageUrl,
  isAvatarSource,
  isMeResponse,
} from "@/lib/contracts/nodus-api";

const profileId = "11111111-1111-4111-8111-111111111111";

const canonical = () => ({
  user: {
    userId: "user-1",
    email: "personal@example.test",
    name: "Personal Nodus",
    role: "PERSONAL",
    emailVerified: true,
    isActive: true,
    isBanned: false,
    personalProfileId: profileId,
    studentProfileId: null,
  },
  personalProfile: {
    id: profileId,
    cpf: "52998224725",
    cref: "123456-G/SP",
    telefone: "+5511999999999",
    especialidade: "Hipertrofia",
  },
  studentProfile: null,
  onboarding: { required: false, missingFields: [] },
});

describe("isMeResponse — contrato proposto VOR-178 (foto de perfil)", () => {
  it("keeps accepting the current /api/me response without image or avatarSource", () => {
    expect(isMeResponse(canonical())).toBe(true);
  });

  it.each([
    "NONE",
    "GOOGLE",
    "CUSTOM",
  ])("accepts user.avatarSource %s with image null or https", (avatarSource) => {
    const withNull = canonical();
    expect(
      isMeResponse({
        ...withNull,
        user: { ...withNull.user, image: null, avatarSource },
      }),
    ).toBe(true);
    expect(
      isMeResponse({
        ...withNull,
        user: {
          ...withNull.user,
          image: "https://lh3.googleusercontent.com/a/avatar.jpg",
          avatarSource,
        },
      }),
    ).toBe(true);
  });

  it("accepts an https image without avatarSource and image null alone", () => {
    const base = canonical();
    expect(
      isMeResponse({
        ...base,
        user: { ...base.user, image: "https://cdn.example.test/avatar.webp" },
      }),
    ).toBe(true);
    expect(isMeResponse({ ...base, user: { ...base.user, image: null } })).toBe(true);
  });

  it.each([
    ["enum desconhecido", { avatarSource: "FACEBOOK" }],
    ["tipo errado", { avatarSource: 1 }],
    ["http sem TLS", { image: "http://cdn.example.test/avatar.webp" }],
    ["url relativa", { image: "/avatar.webp" }],
    ["javascript", { image: "javascript:alert(1)" }],
    ["string vazia", { image: "" }],
    ["número", { image: 123 }],
    ["url com credenciais", { image: "https://user:pass@cdn.example.test/a.webp" }],
  ])("rejects invalid optional photo fields (%s)", (_label, overrides) => {
    const base = canonical();
    expect(isMeResponse({ ...base, user: { ...base.user, ...overrides } })).toBe(false);
  });

  it("validates image url and avatarSource helpers strictly", () => {
    expect(isAvatarImageUrl("https://cdn.example.test/a.webp?size=512")).toBe(true);
    expect(isAvatarImageUrl("http://cdn.example.test/a.webp")).toBe(false);
    expect(isAvatarImageUrl("data:image/png;base64,AAAA")).toBe(false);
    expect(isAvatarSource("NONE")).toBe(true);
    expect(isAvatarSource("GOOGLE")).toBe(true);
    expect(isAvatarSource("CUSTOM")).toBe(true);
    expect(isAvatarSource("custom")).toBe(false);
    expect(isAvatarSource(undefined)).toBe(false);
  });
});
