export type PersonalProfileField = "cpf" | "cref" | "telefone";

export interface PersonalProfileFormValues {
  cpf: string;
  cref: string;
  telefone: string;
  especialidade: string;
}

export interface PersonalProfilePayload {
  cpf: string;
  cref: string;
  telefone: string;
  especialidade: string;
}

export type PersonalProfileFieldErrors = Partial<Record<PersonalProfileField, string>>;

/**
 * UFs brasileiras aceitas no formato regional do CREF (ex.: 123456-G/SP).
 */
const BRAZILIAN_UFS = new Set([
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
]);

const CPF_DIGITS = 11;
const CREF_MIN_LENGTH = 3;
const CREF_MAX_LENGTH = 20;
const PHONE_MIN_LOCAL_DIGITS = 10;
const PHONE_MAX_LOCAL_DIGITS = 11;

export function onlyAsciiDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

export function formatCpf(value: string): string {
  const digits = onlyAsciiDigits(value).slice(0, CPF_DIGITS);
  const parts = [
    digits.slice(0, 3),
    digits.slice(3, 6),
    digits.slice(6, 9),
    digits.slice(9, 11),
  ];

  let formatted = parts[0];
  if (parts[1]) formatted += `.${parts[1]}`;
  if (parts[2]) formatted += `.${parts[2]}`;
  if (parts[3]) formatted += `-${parts[3]}`;
  return formatted;
}

export function normalizeCpf(value: string): string {
  return onlyAsciiDigits(value);
}

/**
 * Valida CPF brasileiro: 11 dígitos ASCII (com ou sem máscara), rejeita
 * sequências repetidas e confere os dois dígitos verificadores (módulo 11).
 * O backend (NodusAuthService/DB) aceita qualquer sequência de 11 dígitos;
 * esta validação mais estrita evita enviar CPFs inválidos pelo front.
 */
export function validateCpf(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Informe o CPF.";

  const withoutMask = trimmed.replace(/[.\-\s]/g, "");
  if (!/^[0-9]{11}$/.test(withoutMask)) {
    return "CPF deve conter 11 dígitos.";
  }

  if (/^([0-9])\1{10}$/.test(withoutMask) || !hasValidCpfCheckDigits(withoutMask)) {
    return "CPF inválido. Confira os números.";
  }

  return null;
}

function hasValidCpfCheckDigits(cpf: string): boolean {
  const digits = [...cpf].map(Number);
  const calculateDigit = (length: number) => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += digits[index] * (length + 1 - index);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return calculateDigit(9) === digits[9] && calculateDigit(10) === digits[10];
}

function attemptRegionalCref(value: string): string | null {
  if (!/^[0-9]/.test(value)) return null;

  const match = value.match(/^([0-9]{1,6})(-?[A-Z](?:\/[A-Z]{1,2})?)$/);
  if (!match) return null;

  const [, digits, remainder] = match;
  const letter = remainder.replace(/^-/, "").charAt(0);
  const slashIndex = remainder.indexOf("/");
  if (slashIndex === -1) return `${digits}-${letter}`;
  return `${digits}-${letter}${remainder.slice(slashIndex)}`;
}

/**
 * Máscara progressiva do CREF: normaliza para maiúsculas e só aplica o
 * formato regional canônico (`123456-G/SP`) quando o restante após os
 * dígitos tem a forma regional completa/parcial esperada. Qualquer outro
 * conteúdo é preservado verbatim (maiúsculas, até 20 chars), sem descartar
 * dígitos nem inventar barra, como o backend aceita.
 */
export function formatCref(value: string): string {
  const cleaned = value.toUpperCase().replace(/[^A-Z0-9/-]/g, "");
  if (!cleaned) return "";
  const limited = cleaned.slice(0, CREF_MAX_LENGTH);
  return attemptRegionalCref(limited) ?? limited;
}

export function normalizeCref(value: string): string {
  return value.trim().toUpperCase();
}

/**
 * O backend normaliza CREF com Trim + ToUpperInvariant e exige 3..20
 * caracteres. Quando o valor tem a forma regional (dígitos + letra + UF),
 * validamos também a UF brasileira; valores genéricos aceitos pelo contrato
 * continuam válidos para não rejeitar algo que o backend aceita.
 */
export function validateCref(value: string): string | null {
  const canonical = normalizeCref(value);
  if (!canonical) return "Informe o CREF.";

  if (canonical.length < CREF_MIN_LENGTH || canonical.length > CREF_MAX_LENGTH) {
    return "CREF deve ter entre 3 e 20 caracteres.";
  }

  if (!/^[A-Z0-9/-]+$/.test(canonical)) {
    return "Use apenas letras, números, hífen e barra no CREF.";
  }

  const regional = canonical.match(/^([0-9]{1,6})-([A-Z])\/([A-Z]{2})$/);
  if (regional && !BRAZILIAN_UFS.has(regional[3])) {
    return "UF do CREF inválida. Use uma UF brasileira, como SP.";
  }

  return null;
}

interface BrazilianPhoneParts {
  localDigits: string;
  countryPrefix: string;
}

function localPhoneDigits(value: string): {
  digits: string;
  countryPrefix: string;
} {
  const trimmed = value.trim();
  const digits = onlyAsciiDigits(trimmed);
  // O modo +55 exige o "+" explícito para não reinterpretar DDD 55 (RS).
  if (trimmed.startsWith("+")) {
    if (digits.startsWith("55")) {
      return { digits: digits.slice(2), countryPrefix: "+55" };
    }
    // Preserva os estados intermediários "+", "+5" e "+55" enquanto o
    // usuário digita o código do país caractere a caractere.
    if ("55".startsWith(digits)) {
      return { digits: "", countryPrefix: `+${digits}` };
    }
  }
  return { digits, countryPrefix: "" };
}

function parseBrazilianPhone(value: string): BrazilianPhoneParts {
  const { digits, countryPrefix } = localPhoneDigits(value);
  return {
    localDigits: digits.slice(0, PHONE_MAX_LOCAL_DIGITS),
    countryPrefix,
  };
}

export function extractBrazilianPhoneLocalDigits(value: string): string {
  return localPhoneDigits(value).digits;
}

/**
 * Máscara progressiva brasileira: `(DD) NNNNN-NNNN` (celular) ou
 * `(DD) NNNN-NNNN` (fixo). Quando o valor traz o código do país, exibe
 * `+55 (DD) ...`. O payload é normalizado para `+55DDNNNNNNNNN`.
 */
export function formatTelefone(value: string): string {
  const { localDigits, countryPrefix } = parseBrazilianPhone(value);
  const ddd = localDigits.slice(0, 2);
  const subscriber = localDigits.slice(2);
  let formatted = countryPrefix;
  if (countryPrefix === "+55" && localDigits) formatted += " ";

  if (ddd) {
    formatted += `(${ddd}`;
    if (ddd.length === 2) formatted += ") ";
  }

  if (subscriber) {
    if (subscriber.length <= 4) {
      formatted += subscriber;
    } else {
      const split = subscriber.length >= 9 ? 5 : 4;
      formatted += `${subscriber.slice(0, split)}-${subscriber.slice(split)}`;
    }
  }

  return formatted.trimEnd();
}

export function normalizeTelefone(value: string): string {
  const localDigits = extractBrazilianPhoneLocalDigits(value);
  return localDigits ? `+55${localDigits}` : "";
}

/**
 * Valida telefone brasileiro (DDD + fixo de 8 dígitos ou celular de 9 dígitos
 * iniciado por 9). Aceita entrada local ou com +55 e normaliza para
 * `+55DDNNNNNNNNN` (12–14 caracteres, dentro do limite <= 20 do backend/DB).
 */
export function validateTelefone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Informe o telefone.";

  const digits = onlyAsciiDigits(trimmed);
  if (trimmed.startsWith("+") && !digits.startsWith("55") && !"55".startsWith(digits)) {
    return "Use o código do Brasil +55.";
  }

  const localDigits = extractBrazilianPhoneLocalDigits(trimmed);
  if (
    localDigits.length < PHONE_MIN_LOCAL_DIGITS ||
    localDigits.length > PHONE_MAX_LOCAL_DIGITS
  ) {
    return "Telefone deve ter DDD e 8 ou 9 dígitos.";
  }
  // Sem "+" explícito, um valor iniciado em "55" é tratado como DDD 55
  // brasileiro (não como código do país); o excesso de dígitos é rejeitado
  // acima em vez de ser reinterpretado silenciosamente.

  const ddd = localDigits.slice(0, 2);
  if (!/^[1-9][1-9]$/.test(ddd)) {
    return "Digite um DDD válido com 2 dígitos.";
  }

  const subscriber = localDigits.slice(2);
  if (subscriber.length === 9) {
    if (!subscriber.startsWith("9")) {
      return "Celular deve ter 9 dígitos começando por 9.";
    }
  } else if (!/^[2-5]/.test(subscriber)) {
    return "Telefone fixo deve começar por 2, 3, 4 ou 5.";
  }

  return null;
}

export function formatPersonalProfileField(
  field: PersonalProfileField,
  value: string,
): string {
  if (field === "cpf") return formatCpf(value);
  if (field === "cref") return formatCref(value);
  return formatTelefone(value);
}

export function normalizePersonalProfileField(
  field: PersonalProfileField,
  value: string,
): string {
  if (field === "cpf") return normalizeCpf(value);
  if (field === "cref") return normalizeCref(value);
  return normalizeTelefone(value);
}

/**
 * Observação: a formatação é aplicada a cada onChange, inclusive durante
 * composição IME; não há tratamento especial de composição nesta máscara.
 */

export function validatePersonalProfileField(
  field: PersonalProfileField,
  value: string,
): string | null {
  if (field === "cpf") return validateCpf(value);
  if (field === "cref") return validateCref(value);
  return validateTelefone(value);
}

function contentCharacters(field: PersonalProfileField, value: string): string {
  if (field === "cref") return value.replace(/[^A-Za-z0-9/-]/g, "");
  if (field === "telefone") return value.replace(/[^0-9+]/g, "");
  return onlyAsciiDigits(value);
}

function caretPositionForRawPrefix(
  field: PersonalProfileField,
  rawPrefix: string,
  formatted: string,
): number {
  const content = contentCharacters(field, rawPrefix);
  let searchFrom = 0;
  let caret = 0;
  for (const char of content) {
    // CREF é normalizado para maiúsculas; separadores explícitos ("-" e "/")
    // contam como conteúdo para o cursor não ficar antes deles.
    const wanted = field === "cref" ? char.toUpperCase() : char;
    const found = formatted.indexOf(wanted, searchFrom);
    if (found === -1) continue;
    caret = found + 1;
    searchFrom = found + 1;
  }
  return caret;
}

export interface FormattedFieldWithCaret {
  value: string;
  caret: number;
}

/**
 * Formata o valor preservando o cursor pelo alinhamento dos caracteres de
 * conteúdo (dígitos para CPF; alfanuméricos, "-" e "/" para CREF; dígitos e
 * "+" para telefone) entre o prefixo antes do cursor e o valor formatado.
 * Assim colar, editar no meio, backspace e setas não "pulam" o cursor para o
 * fim nem o movem para antes de separadores digitados explicitamente.
 */
export function formatFieldWithCaret(
  field: PersonalProfileField,
  rawValue: string,
  rawCaret: number,
): FormattedFieldWithCaret {
  const value = formatPersonalProfileField(field, rawValue);
  const safeCaret = Math.max(0, Math.min(rawCaret, rawValue.length));
  const caret = caretPositionForRawPrefix(field, rawValue.slice(0, safeCaret), value);
  return { value, caret };
}

const PROFILE_FIELDS: PersonalProfileField[] = ["cpf", "cref", "telefone"];

export function validatePersonalProfileValues(
  values: Pick<PersonalProfileFormValues, PersonalProfileField>,
): PersonalProfileFieldErrors {
  const errors: PersonalProfileFieldErrors = {};
  for (const field of PROFILE_FIELDS) {
    const message = validatePersonalProfileField(field, values[field]);
    if (message) errors[field] = message;
  }
  return errors;
}

export function hasPersonalProfileErrors(errors: PersonalProfileFieldErrors): boolean {
  return PROFILE_FIELDS.some((field) => errors[field] !== undefined);
}

export function buildPersonalProfilePayload(
  values: PersonalProfileFormValues,
): PersonalProfilePayload {
  return {
    cpf: normalizePersonalProfileField("cpf", values.cpf),
    cref: normalizePersonalProfileField("cref", values.cref),
    telefone: normalizePersonalProfileField("telefone", values.telefone),
    especialidade: values.especialidade.trim(),
  };
}

export const PERSONAL_PROFILE_FIELD_ORDER: readonly PersonalProfileField[] =
  PROFILE_FIELDS;

export const PERSONAL_PROFILE_FIELD_LABELS: Record<PersonalProfileField, string> = {
  cpf: "CPF",
  cref: "CREF",
  telefone: "Telefone",
};

export const PERSONAL_PROFILE_FIELD_HINTS: Record<PersonalProfileField, string> = {
  cpf: "Informe os 11 dígitos. Ex.: 529.982.247-25.",
  cref: "Formato regional, ex.: 123456-G/SP.",
  telefone: "Com DDD, ex.: (11) 99999-9999. Aceita +55.",
};
