import { describe, expect, it } from "vitest";
import {
  buildPersonalProfilePayload,
  formatCpf,
  formatCref,
  formatFieldWithCaret,
  formatTelefone,
  hasPersonalProfileErrors,
  normalizeCpf,
  normalizeCref,
  normalizeTelefone,
  validateCpf,
  validateCref,
  validatePersonalProfileValues,
  validateTelefone,
} from "./personal-profile-form";

describe("CPF mask, validation and normalization", () => {
  it("masks progressively and accepts pasted digits or formatted CPF", () => {
    expect(formatCpf("")).toBe("");
    expect(formatCpf("529")).toBe("529");
    expect(formatCpf("5299")).toBe("529.9");
    expect(formatCpf("5299822")).toBe("529.982.2");
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(formatCpf("529.982.247-25")).toBe("529.982.247-25");
    expect(formatCpf("529 982 247 25")).toBe("529.982.247-25");
    expect(formatCpf("529982247250000")).toBe("529.982.247-25");
    expect(formatCpf("abc529def982ghi247jk25")).toBe("529.982.247-25");
  });

  it("requires 11 ASCII digits, rejects repeated sequences and validates both check digits", () => {
    expect(validateCpf("")).toBe("Informe o CPF.");
    expect(validateCpf("   ")).toBe("Informe o CPF.");
    expect(validateCpf("529.982.247-2")).toBe("CPF deve conter 11 dígitos.");
    expect(validateCpf("529982247250")).toBe("CPF deve conter 11 dígitos.");
    expect(validateCpf("52998224725a")).toBe("CPF deve conter 11 dígitos.");
    expect(validateCpf("abc")).toBe("CPF deve conter 11 dígitos.");

    // CPFs fictícios/sintéticos válidos (nenhum dado real).
    expect(validateCpf("529.982.247-25")).toBeNull();
    expect(validateCpf("52998224725")).toBeNull();
    expect(validateCpf("111.444.777-35")).toBeNull();
    expect(validateCpf("123.456.789-09")).toBeNull();
    expect(validateCpf("390.533.447-05")).toBeNull();

    // Sequências repetidas.
    expect(validateCpf("00000000000")).toBe("CPF inválido. Confira os números.");
    expect(validateCpf("11111111111")).toBe("CPF inválido. Confira os números.");
    expect(validateCpf("111.111.111-11")).toBe("CPF inválido. Confira os números.");
    expect(validateCpf("99999999999")).toBe("CPF inválido. Confira os números.");

    // DV1 e DV2 incorretos.
    expect(validateCpf("529.982.247-15")).toBe("CPF inválido. Confira os números.");
    expect(validateCpf("529.982.247-24")).toBe("CPF inválido. Confira os números.");
  });

  it("normalizes the payload to the 11 digit backend format", () => {
    expect(normalizeCpf("529.982.247-25")).toBe("52998224725");
    expect(normalizeCpf(" 529 982 247 25 ")).toBe("52998224725");
  });
});

describe("CREF mask, validation and normalization", () => {
  it("uppercases and applies the regional mask only for the matching regional remainder", () => {
    expect(formatCref("")).toBe("");
    expect(formatCref("123456")).toBe("123456");
    expect(formatCref("123456g")).toBe("123456-G");
    expect(formatCref("123456gs")).toBe("123456GS");
    expect(formatCref("123456gsp")).toBe("123456GSP");
    expect(formatCref("123456-GS")).toBe("123456-GS");
    expect(formatCref("123456-GS/SP")).toBe("123456-GS/SP");
    expect(formatCref("123456-G/S")).toBe("123456-G/S");
    expect(formatCref("123456-G/SP")).toBe("123456-G/SP");
    expect(formatCref(" 54321-g/sp ")).toBe("54321-G/SP");
    expect(formatCref("cref123")).toBe("CREF123");
    expect(formatCref("1234G56")).toBe("1234G56");
    expect(formatCref("12A345")).toBe("12A345");
    expect(formatCref("12A345...")).toBe("12A345");
    expect(formatCref("123456-")).toBe("123456-");
    expect(formatCref("12345678901")).toBe("12345678901");
    expect(formatCref("A".repeat(25))).toBe("A".repeat(20));
  });

  it("never discards digits after a letter and never turns a displayed value into self-rejected CREF", () => {
    for (const raw of [
      "1234G56",
      "12A345",
      "123456GS",
      "123456-GS",
      "123456-GS/SP",
      "123456GSP",
      "CREF123",
      "123456-G",
      "123456-G/S",
    ]) {
      const displayed = formatCref(raw);
      expect(displayed).toBe(raw.toUpperCase());
      expect(validateCref(displayed)).toBeNull();
    }
    expect(formatCref("123456-G/XX")).toBe("123456-G/XX");
    expect(validateCref(formatCref("123456-G/XX"))).toBe(
      "UF do CREF inválida. Use uma UF brasileira, como SP.",
    );
  });

  it("validates the backend length and the regional format when present", () => {
    expect(validateCref("")).toBe("Informe o CREF.");
    expect(validateCref("AB")).toBe("CREF deve ter entre 3 e 20 caracteres.");
    expect(validateCref("A".repeat(21))).toBe("CREF deve ter entre 3 e 20 caracteres.");
    expect(validateCref("123456-G/SP")).toBeNull();
    expect(validateCref(" 54321-g/sp ")).toBeNull();
    expect(validateCref("123-G/RJ")).toBeNull();
    expect(validateCref("CREF123")).toBeNull();
    expect(validateCref("123456")).toBeNull();
    expect(validateCref("1234G56")).toBeNull();
    expect(validateCref("12A345")).toBeNull();
    expect(validateCref("123456-GS")).toBeNull();
    expect(validateCref("123456-GS/SP")).toBeNull();
    expect(validateCref("123456-G/XX")).toBe(
      "UF do CREF inválida. Use uma UF brasileira, como SP.",
    );
    expect(validateCref("123456-G/SPX")).toBeNull();
    expect(validateCref("123456G/SP/extra")).toBeNull();
    expect(validateCref("CREF 123")).toBe(
      "Use apenas letras, números, hífen e barra no CREF.",
    );
  });

  it("normalizes CREF with trim and uppercase like the backend", () => {
    expect(normalizeCref(" 54321-g/sp ")).toBe("54321-G/SP");
    expect(normalizeCref("cref123")).toBe("CREF123");
  });
});

describe("Brazilian phone mask, validation and normalization", () => {
  it("masks mobile, landline and country-coded inputs progressively", () => {
    expect(formatTelefone("")).toBe("");
    expect(formatTelefone("11")).toBe("(11)");
    expect(formatTelefone("119")).toBe("(11) 9");
    expect(formatTelefone("119999")).toBe("(11) 9999");
    expect(formatTelefone("11999999999")).toBe("(11) 99999-9999");
    expect(formatTelefone("1133334444")).toBe("(11) 3333-4444");
    expect(formatTelefone("+5511999999999")).toBe("+55 (11) 99999-9999");
    expect(formatTelefone("5511999999999")).toBe("(55) 11999-9999");
    expect(formatTelefone("(11) 99999-9999")).toBe("(11) 99999-9999");
    expect(formatTelefone("+55 (11) 99999-9999")).toBe("+55 (11) 99999-9999");
  });

  it("validates Brazilian DDD, landline and mobile rules", () => {
    expect(validateTelefone("")).toBe("Informe o telefone.");
    expect(validateTelefone("12345678")).toBe("Telefone deve ter DDD e 8 ou 9 dígitos.");
    expect(validateTelefone("(11) 99999-9999")).toBeNull();
    expect(validateTelefone("(11) 3333-4444")).toBeNull();
    expect(validateTelefone("+55 (11) 99999-9999")).toBeNull();
    expect(validateTelefone("+55 11 3333-4444")).toBeNull();
    // Sem "+" explícito, "55..." é DDD 55 (RS) local, não código do país.
    expect(validateTelefone("55999999999")).toBeNull();
    expect(validateTelefone("5511999999999")).toBe(
      "Telefone deve ter DDD e 8 ou 9 dígitos.",
    );
    expect(validateTelefone("559999999999")).toBe(
      "Telefone deve ter DDD e 8 ou 9 dígitos.",
    );
    expect(validateTelefone("(00) 99999-9999")).toBe(
      "Digite um DDD válido com 2 dígitos.",
    );
    expect(validateTelefone("(10) 99999-9999")).toBe(
      "Digite um DDD válido com 2 dígitos.",
    );
    expect(validateTelefone("(11) 89999-9999")).toBe(
      "Celular deve ter 9 dígitos começando por 9.",
    );
    expect(validateTelefone("(11) 9999-9999")).toBe(
      "Telefone fixo deve começar por 2, 3, 4 ou 5.",
    );
    expect(validateTelefone("+1 (11) 99999-9999")).toBe("Use o código do Brasil +55.");
  });

  it("normalizes to the canonical +55 payload within the 20 char contract", () => {
    expect(normalizeTelefone("(11) 99999-9999")).toBe("+5511999999999");
    expect(normalizeTelefone("+55 (11) 3333-4444")).toBe("+551133334444");
    expect(normalizeTelefone("+5511999999999")).toBe("+5511999999999");
    expect(normalizeTelefone("55999999999")).toBe("+5555999999999");
    expect(normalizeTelefone("")).toBe("");
    expect(normalizeTelefone("(11) 99999-9999").length).toBeLessThanOrEqual(20);
  });
});

describe("caret preservation on paste, middle edit and backspace", () => {
  it("keeps the caret after pasted/typed digits instead of jumping", () => {
    expect(formatFieldWithCaret("cpf", "52998224725", 11)).toEqual({
      value: "529.982.247-25",
      caret: 14,
    });
    expect(formatFieldWithCaret("cref", "54321-g/sp", 10)).toEqual({
      value: "54321-G/SP",
      caret: 10,
    });
    expect(formatFieldWithCaret("telefone", "11999999999", 11)).toEqual({
      value: "(11) 99999-9999",
      caret: 15,
    });
  });

  it("preserves the caret position when inserting in the middle", () => {
    expect(formatFieldWithCaret("cpf", "5299.982.247-25", 3)).toEqual({
      value: "529.998.224-72",
      caret: 3,
    });
    expect(formatFieldWithCaret("telefone", "1199 9999-9999", 4)).toEqual({
      value: "(11) 99999-9999",
      caret: 7,
    });
  });

  it("edits CREF after a letter or in the middle without dropping characters", () => {
    expect(formatFieldWithCaret("cref", "12A9345", 4)).toEqual({
      value: "12A9345",
      caret: 4,
    });
    expect(formatFieldWithCaret("cref", "12A45", 4)).toEqual({
      value: "12A45",
      caret: 4,
    });
    expect(formatFieldWithCaret("cref", "1234G56", 7)).toEqual({
      value: "1234G56",
      caret: 7,
    });
    expect(formatFieldWithCaret("cref", "123456-GS", 10)).toEqual({
      value: "123456-GS",
      caret: 9,
    });
  });

  it("handles backspace in the middle without moving the cursor to the end", () => {
    expect(formatFieldWithCaret("cpf", "529.82.247-25", 4)).toEqual({
      value: "529.822.472-5",
      caret: 3,
    });
    expect(formatFieldWithCaret("telefone", "(11) 99999999", 6)).toEqual({
      value: "(11) 9999-9999",
      caret: 6,
    });
  });

  it("handles empty values, caret bounds and deleting separators", () => {
    expect(formatFieldWithCaret("cpf", "", 0)).toEqual({ value: "", caret: 0 });
    expect(formatFieldWithCaret("telefone", "(11) ", 0)).toEqual({
      value: "(11)",
      caret: 0,
    });
    expect(formatFieldWithCaret("cpf", "52998224725", 999)).toEqual({
      value: "529.982.247-25",
      caret: 14,
    });
    expect(formatFieldWithCaret("cpf", "52998224725", -5)).toEqual({
      value: "529.982.247-25",
      caret: 0,
    });
  });
});

describe("personal profile form validation and payload", () => {
  it("validates all fields together and detects remaining errors", () => {
    expect(validatePersonalProfileValues({ cpf: "", cref: "", telefone: "" })).toEqual({
      cpf: "Informe o CPF.",
      cref: "Informe o CREF.",
      telefone: "Informe o telefone.",
    });
    expect(hasPersonalProfileErrors({ cpf: "erro" })).toBe(true);
    expect(hasPersonalProfileErrors({})).toBe(false);
    expect(
      validatePersonalProfileValues({
        cpf: "529.982.247-25",
        cref: "123456-G/SP",
        telefone: "(11) 99999-9999",
      }),
    ).toEqual({});
  });

  it("builds the normalized payload expected by the backend contract", () => {
    expect(
      buildPersonalProfilePayload({
        cpf: "529.982.247-25",
        cref: " 54321-g/sp ",
        telefone: "+55 (11) 99999-9999",
        especialidade: " Hipertrofia ",
      }),
    ).toEqual({
      cpf: "52998224725",
      cref: "54321-G/SP",
      telefone: "+5511999999999",
      especialidade: "Hipertrofia",
    });
  });
});
