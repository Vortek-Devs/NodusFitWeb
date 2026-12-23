import { describe, expect, it } from "vitest";
import {
  getPasswordStrength,
  isEmail,
  MAX_PASSWORD_LENGTH,
  validateNewPassword,
} from "./password-policy";

describe("password policy", () => {
  it("keeps the registration strength rule: length 8 plus one extra class", () => {
    expect(getPasswordStrength("")).toEqual({ score: 1, label: "Fraca" });
    expect(getPasswordStrength("12345678")).toEqual({ score: 2, label: "Razoavel" });
    expect(getPasswordStrength("Abcdefgh")).toEqual({ score: 2, label: "Razoavel" });
    expect(getPasswordStrength("Abcdefg1")).toEqual({ score: 3, label: "Boa" });
    expect(getPasswordStrength("Abcdefg1!")).toEqual({ score: 4, label: "Forte" });
  });

  it("recognizes simple emails used by the recovery form", () => {
    expect(isEmail("pessoa@exemplo.com")).toBe(true);
    expect(isEmail("  pessoa@exemplo.com  ")).toBe(true);
    expect(isEmail("pessoa@exemplo")).toBe(false);
    expect(isEmail("pessoa exemplo.com")).toBe(false);
  });

  it("rejects short, weak, too long and mismatched new passwords", () => {
    expect(validateNewPassword("1234567", "1234567")).toEqual({
      password:
        "Use ao menos 8 caracteres, com números, símbolos ou letras maiúsculas e minúsculas.",
    });
    expect(validateNewPassword("abcdefg", "abcdefg")).toEqual({
      password:
        "Use ao menos 8 caracteres, com números, símbolos ou letras maiúsculas e minúsculas.",
    });
    expect(validateNewPassword("abcdefgh", "abcdefgh")).toEqual({
      password:
        "Use ao menos 8 caracteres, com números, símbolos ou letras maiúsculas e minúsculas.",
    });
    expect(validateNewPassword("Abcdefgh", "Abcdefgh")).toEqual({});
    expect(validateNewPassword("12345678", "12345678")).toEqual({});
    expect(
      validateNewPassword("A".repeat(MAX_PASSWORD_LENGTH + 1), "A".repeat(129)),
    ).toEqual({
      password: "A senha deve ter no máximo 128 caracteres.",
    });
    expect(validateNewPassword("SenhaForte123", "SenhaForte124")).toEqual({
      confirmPassword: "As senhas não conferem.",
    });
    expect(validateNewPassword("SenhaForte123", "SenhaForte123")).toEqual({});
  });
});
