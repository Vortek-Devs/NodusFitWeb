import { describe, expect, it } from "vitest";
import {
  buildPersonalProfilePayload,
  type FormattedFieldWithCaret,
  formatCpf,
  formatCref,
  formatFieldWithCaret,
  formatTelefone,
  hasPersonalProfileErrors,
  normalizeCpf,
  normalizeCref,
  normalizeTelefone,
  onlyAsciiDigits,
  type PersonalProfileField,
  validateCpf,
  validateCref,
  validatePersonalProfileValues,
  validateTelefone,
} from "./personal-profile-form";

function typeCharacters(
  field: PersonalProfileField,
  initial: FormattedFieldWithCaret,
  text: string,
): FormattedFieldWithCaret[] {
  let state = initial;
  const steps: FormattedFieldWithCaret[] = [];
  for (const char of text) {
    const rawValue = `${state.value.slice(0, state.caret)}${char}${state.value.slice(state.caret)}`;
    const rawCaret = state.caret + char.length;
    state = formatFieldWithCaret(field, rawValue, rawCaret);
    steps.push(state);
  }
  return steps;
}

function pressBackspace(
  field: PersonalProfileField,
  state: FormattedFieldWithCaret,
): FormattedFieldWithCaret {
  if (state.caret <= 0) return formatFieldWithCaret(field, state.value, 0);
  const rawValue = `${state.value.slice(0, state.caret - 1)}${state.value.slice(state.caret)}`;
  return formatFieldWithCaret(field, rawValue, state.caret - 1);
}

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

  it("keeps the caret after explicitly typed separators character by character", () => {
    const steps = typeCharacters("cref", { value: "", caret: 0 }, "123456-G/SP");
    expect(steps.map((step) => step.value)).toEqual([
      "1",
      "12",
      "123",
      "1234",
      "12345",
      "123456",
      "123456-",
      "123456-G",
      "123456-G/",
      "123456-G/S",
      "123456-G/SP",
    ]);
    expect(steps.map((step) => step.caret)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const final = steps[steps.length - 1];
    expect(final).toEqual({ value: "123456-G/SP", caret: 11 });
    expect(validateCref(final.value)).toBeNull();
    expect(
      buildPersonalProfilePayload({
        cpf: "52998224725",
        cref: final.value,
        telefone: "11999999999",
        especialidade: "Hipertrofia",
      }).cref,
    ).toBe("123456-G/SP");
  });

  it("still auto-inserts the regional hyphen and keeps the caret after it", () => {
    const steps = typeCharacters("cref", { value: "123456", caret: 6 }, "g/sp");
    expect(steps).toEqual([
      { value: "123456-G", caret: 8 },
      { value: "123456-G/", caret: 9 },
      { value: "123456-G/S", caret: 10 },
      { value: "123456-G/SP", caret: 11 },
    ]);
  });

  it("preserves the caret during CREF middle edits, separator deletion and backspace", () => {
    const full = { value: "123456-G/SP", caret: 11 };

    const beforeHyphen = formatFieldWithCaret("cref", full.value, 7);
    expect(beforeHyphen).toEqual({ value: "123456-G/SP", caret: 7 });
    expect(typeCharacters("cref", beforeHyphen, "G")).toEqual([
      { value: "123456-GG/SP", caret: 8 },
    ]);
    expect(pressBackspace("cref", beforeHyphen)).toEqual({
      value: "123456-G/SP",
      caret: 6,
    });

    const beforeLetter = formatFieldWithCaret("cref", full.value, 8);
    expect(beforeLetter).toEqual({ value: "123456-G/SP", caret: 8 });
    const removedLetter = pressBackspace("cref", beforeLetter);
    expect(removedLetter).toEqual({ value: "123456-/SP", caret: 7 });
    expect(typeCharacters("cref", removedLetter, "H")).toEqual([
      { value: "123456-H/SP", caret: 8 },
    ]);

    const beforeSlash = formatFieldWithCaret("cref", full.value, 9);
    expect(beforeSlash).toEqual({ value: "123456-G/SP", caret: 9 });
    expect(pressBackspace("cref", beforeSlash)).toEqual({
      value: "123456-GSP",
      caret: 8,
    });
  });

  it("handles pasted CREF content at the end and in the middle with explicit separators", () => {
    expect(formatFieldWithCaret("cref", "123456-G/SP", 11)).toEqual({
      value: "123456-G/SP",
      caret: 11,
    });
    // Cola "123456-G/" no início de "SP": o cursor fica após a barra colada, antes de "SP".
    expect(formatFieldWithCaret("cref", "123456-G/SP", 9)).toEqual({
      value: "123456-G/SP",
      caret: 9,
    });
  });

  it("preserves positions for verbatim CREF values kept by formatCref", () => {
    for (const value of ["1234G56", "12A345", "CREF123", "123456-GS"]) {
      expect(formatCref(value)).toBe(value);
      expect(formatFieldWithCaret("cref", value, value.length)).toEqual({
        value,
        caret: value.length,
      });
      expect(validateCref(value)).toBeNull();
    }
    expect(formatFieldWithCaret("cref", "1234G56", 4)).toEqual({
      value: "1234G56",
      caret: 4,
    });
    expect(formatFieldWithCaret("cref", "123456-GS", 7)).toEqual({
      value: "123456-GS",
      caret: 7,
    });
  });
});

describe("Brazilian phone mask, validation and normalization", () => {
  it("masks mobile and landline national inputs progressively without displaying +55", () => {
    expect(formatTelefone("")).toBe("");
    expect(formatTelefone("11")).toBe("(11)");
    expect(formatTelefone("119")).toBe("(11) 9");
    expect(formatTelefone("119999")).toBe("(11) 9999");
    expect(formatTelefone("11999999999")).toBe("(11) 99999-9999");
    expect(formatTelefone("1133334444")).toBe("(11) 3333-4444");
    expect(formatTelefone("(11) 99999-9999")).toBe("(11) 99999-9999");
    expect(formatTelefone("55999999999")).toBe("(55) 99999-9999");
    expect(formatTelefone("5511999999999")).toBe("(55) 11999-9999");
  });

  it("strips an explicit +55 prefix before masking without duplicating or confusing DDD 55", () => {
    expect(formatTelefone("+5511999999999")).toBe("(11) 99999-9999");
    expect(formatTelefone("+55 (11) 99999-9999")).toBe("(11) 99999-9999");
    expect(formatTelefone("+5555999999999")).toBe("(55) 99999-9999");
    expect(formatTelefone("+55 (55) 99999-9999")).toBe("(55) 99999-9999");
    expect(formatTelefone("+55 11 3333-4444")).toBe("(11) 3333-4444");
    // Prefixos incompletos ou de outro país não viram DDD espúrio no input.
    expect(formatTelefone("+")).toBe("");
    expect(formatTelefone("+5")).toBe("");
    expect(formatTelefone("+55")).toBe("");
  });

  it("masks a national mobile number typed character by character", () => {
    const number = "11999999999";
    const steps = typeCharacters("telefone", { value: "", caret: 0 }, number);
    expect(steps.map((step) => step.value)).toEqual([
      "(1",
      "(11)",
      "(11) 9",
      "(11) 99",
      "(11) 999",
      "(11) 9999",
      "(11) 9999-9",
      "(11) 9999-99",
      "(11) 9999-999",
      "(11) 9999-9999",
      "(11) 99999-9999",
    ]);
    let typedDigits = "";
    for (const [index, step] of steps.entries()) {
      const char = number[index];
      if (char) typedDigits += char;
      expect(step.value.includes("+")).toBe(false);
      expect(onlyAsciiDigits(step.value)).toBe(typedDigits);
    }
    expect(steps[0]).toEqual({ value: "(1", caret: 2 });
    expect(steps[1]).toEqual({ value: "(11)", caret: 3 });
    const final = steps[steps.length - 1];
    expect(final).toEqual({ value: "(11) 99999-9999", caret: 15 });
    expect(validateTelefone(final.value)).toBeNull();
    expect(
      buildPersonalProfilePayload({
        cpf: "52998224725",
        cref: "123456-G/SP",
        telefone: final.value,
        especialidade: "Hipertrofia",
      }).telefone,
    ).toBe("+5511999999999");
  });

  it("keeps local DDD 55 distinct from the country code when there is no +", () => {
    const localSteps = typeCharacters("telefone", { value: "", caret: 0 }, "55999999999");
    expect(localSteps.some((step) => step.value.includes("+"))).toBe(false);
    const localFinal = localSteps[localSteps.length - 1];
    expect(localFinal).toEqual({ value: "(55) 99999-9999", caret: 15 });
    expect(validateTelefone(localFinal.value)).toBeNull();
    expect(normalizeTelefone(localFinal.value)).toBe("+5555999999999");
    expect(formatTelefone("+5555999999999")).toBe("(55) 99999-9999");
    expect(formatTelefone("+55 (55) 99999-9999")).toBe("(55) 99999-9999");
    expect(validateTelefone("+5555999999999")).toBeNull();
    expect(validateTelefone("+55 (55) 99999-9999")).toBeNull();
    expect(normalizeTelefone("+55 (55) 99999-9999")).toBe("+5555999999999");
    expect(
      buildPersonalProfilePayload({
        cpf: "52998224725",
        cref: "123456-G/SP",
        telefone: localFinal.value,
        especialidade: "Hipertrofia",
      }).telefone,
    ).toBe("+5555999999999");

    const ambiguousSteps = typeCharacters(
      "telefone",
      { value: "", caret: 0 },
      "5511999999999",
    );
    const ambiguousFinal = ambiguousSteps[ambiguousSteps.length - 1];
    expect(ambiguousFinal).toEqual({ value: "(55) 11999-9999", caret: 15 });
    expect(validateTelefone(ambiguousFinal.value)).toBe(
      "Celular deve ter 9 dígitos começando por 9.",
    );
    expect(validateTelefone("5511999999999")).toBe(
      "Telefone deve ter DDD e 8 ou 9 dígitos.",
    );
  });

  it("validates Brazilian DDD, landline and mobile rules", () => {
    expect(validateTelefone("")).toBe("Informe o telefone.");
    expect(validateTelefone("12345678")).toBe("Telefone deve ter DDD e 8 ou 9 dígitos.");
    expect(validateTelefone("(11) 99999-9999")).toBeNull();
    expect(validateTelefone("(11) 3333-4444")).toBeNull();
    expect(validateTelefone("+55 (11) 99999-9999")).toBeNull();
    expect(validateTelefone("+5511999999999")).toBeNull();
    expect(validateTelefone("+55 11 3333-4444")).toBeNull();
    expect(validateTelefone("+")).toBe("Use o código do Brasil +55.");
    expect(validateTelefone("+5")).toBe("Use o código do Brasil +55.");
    expect(validateTelefone("+55")).toBe("Telefone deve ter DDD e 8 ou 9 dígitos.");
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
    expect(normalizeTelefone("+55 (11) 99999-9999")).toBe("+5511999999999");
    expect(normalizeTelefone("+55 (11) 3333-4444")).toBe("+551133334444");
    expect(normalizeTelefone("+5511999999999")).toBe("+5511999999999");
    expect(normalizeTelefone("+5555999999999")).toBe("+5555999999999");
    expect(normalizeTelefone("(55) 99999-9999")).toBe("+5555999999999");
    expect(normalizeTelefone("55999999999")).toBe("+5555999999999");
    expect(normalizeTelefone("+55 (55) 99999-9999")).toBe("+5555999999999");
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

  it("preserves the caret while editing national phones, pasting +55 and backspacing", () => {
    const full = { value: "(11) 99999-9999", caret: 15 };
    expect(formatFieldWithCaret("telefone", "11999999999", 11)).toEqual(full);
    expect(formatFieldWithCaret("telefone", "+5511999999999", 14)).toEqual(full);
    expect(formatFieldWithCaret("telefone", "+55 (11) 99999-9999", 19)).toEqual(full);
    expect(formatFieldWithCaret("telefone", "+5555999999999", 14)).toEqual({
      value: "(55) 99999-9999",
      caret: 15,
    });
    expect(formatFieldWithCaret("telefone", "+55 (55) 99999-9999", 19)).toEqual({
      value: "(55) 99999-9999",
      caret: 15,
    });
    expect(formatFieldWithCaret("telefone", full.value, 12)).toEqual({
      value: "(11) 99999-9999",
      caret: 12,
    });

    // Inserção no meio de um número nacional: o cursor fica após o dígito inserido.
    const middle = formatFieldWithCaret("telefone", "(11) 3333-4444", 6);
    expect(middle).toEqual({ value: "(11) 3333-4444", caret: 6 });
    expect(typeCharacters("telefone", middle, "9")).toEqual([
      { value: "(11) 39333-4444", caret: 7 },
    ]);

    expect(pressBackspace("telefone", full)).toEqual({
      value: "(11) 9999-9999",
      caret: 14,
    });
    expect(pressBackspace("telefone", { value: "(1", caret: 2 })).toEqual({
      value: "",
      caret: 0,
    });
    expect(formatFieldWithCaret("telefone", "+", 1)).toEqual({ value: "", caret: 0 });
    expect(formatFieldWithCaret("telefone", "+5", 2)).toEqual({ value: "", caret: 0 });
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
