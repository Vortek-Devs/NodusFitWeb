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
 * O contrato do backend (NodusAuthService.ValidatePersonalInput + DB
 * personal_profiles_cpf_format_check) exige exatamente 11 dígitos ASCII.
 * Não validamos dígitos verificadores aqui de propósito: o backend e seus
 * testes aceitam qualquer sequência de 11 dígitos (ex.: 111.222.333-44).
 */
export function validateCpf(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Informe o CPF.";
  if (normalizeCpf(trimmed).length !== CPF_DIGITS) {
    return "CPF deve conter 11 dígitos.";
  }
  return null;
}

function attemptRegionalCref(value: string): string | null {
  if (!/^[0-9]/.test(value)) return null;

  const match = value.match(/^([0-9]{1,6})(.*)$/);
  if (!match) return null;

  const [, digits, remainder] = match;
  if (/^[0-9]/.test(remainder)) return null;

  const letters = remainder.replace(/[^A-Z]/g, "");
  if (letters.length > 3) return null;

  if (!letters) return digits;

  const category = letters.slice(0, 1);
  const uf = letters.slice(1, 3);
  return uf ? `${digits}-${category}/${uf}` : `${digits}-${category}`;
}

/**
 * Máscara progressiva do CREF: normaliza para maiúsculas e, quando o valor
 * começa por dígitos seguidos de letras, aplica o formato regional canônico
 * `123456-G/SP`. Valores no formato legado/contratual (ex.: `CREF123`) são
 * preservados em maiúsculas, até 20 caracteres, como o backend aceita.
 */
export function formatCref(value: string): string {
  const cleaned = value.toUpperCase().replace(/[^A-Z0-9/-]/g, "");
  if (!cleaned) return "";
  return (attemptRegionalCref(cleaned) ?? cleaned.slice(0, CREF_MAX_LENGTH)) || "";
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
  if (regional) {
    if (!BRAZILIAN_UFS.has(regional[3])) {
      return "UF do CREF inválida. Use uma UF brasileira, como SP.";
    }
    return null;
  }

  if (/^[0-9]/.test(canonical) && /[/-]/.test(canonical)) {
    return "Formato do CREF inválido. Use, por exemplo, 123456-G/SP.";
  }

  return null;
}

interface BrazilianPhoneParts {
  localDigits: string;
  showCountryCode: boolean;
}

function parseBrazilianPhone(value: string): BrazilianPhoneParts {
  const trimmed = value.trim();
  const digits = onlyAsciiDigits(trimmed);
  const hasCountryCode =
    digits.startsWith("55") && (trimmed.startsWith("+") || digits.length >= 12);
  const localDigits = (hasCountryCode ? digits.slice(2) : digits).slice(
    0,
    PHONE_MAX_LOCAL_DIGITS,
  );

  return {
    localDigits,
    showCountryCode: hasCountryCode && (trimmed.startsWith("+") || digits.length >= 12),
  };
}

export function extractBrazilianPhoneLocalDigits(value: string): string {
  return parseBrazilianPhone(value).localDigits;
}

/**
 * Máscara progressiva brasileira: `(DD) NNNNN-NNNN` (celular) ou
 * `(DD) NNNN-NNNN` (fixo). Quando o valor traz o código do país, exibe
 * `+55 (DD) ...`. O payload é normalizado para `+55DDNNNNNNNNN`.
 */
export function formatTelefone(value: string): string {
  const { localDigits, showCountryCode } = parseBrazilianPhone(value);
  const ddd = localDigits.slice(0, 2);
  const subscriber = localDigits.slice(2);
  let formatted = showCountryCode ? "+55 " : "";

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
  if (trimmed.startsWith("+") && !digits.startsWith("55")) {
    return "Use o código do Brasil +55.";
  }

  const localDigits = extractBrazilianPhoneLocalDigits(trimmed);
  if (
    localDigits.length < PHONE_MIN_LOCAL_DIGITS ||
    localDigits.length > PHONE_MAX_LOCAL_DIGITS
  ) {
    return "Telefone deve ter DDD e 8 ou 9 dígitos.";
  }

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

export function validatePersonalProfileField(
  field: PersonalProfileField,
  value: string,
): string | null {
  if (field === "cpf") return validateCpf(value);
  if (field === "cref") return validateCref(value);
  return validateTelefone(value);
}

function countSignificant(value: string, field: PersonalProfileField): number {
  const pattern = field === "cref" ? /[A-Za-z0-9]/g : /[0-9]/g;
  return value.match(pattern)?.length ?? 0;
}

function caretPositionForSignificantCount(
  formatted: string,
  significantCount: number,
  field: PersonalProfileField,
): number {
  if (significantCount <= 0) return 0;
  const pattern = field === "cref" ? /[A-Za-z0-9]/ : /[0-9]/;
  let seen = 0;
  for (let index = 0; index < formatted.length; index += 1) {
    if (pattern.test(formatted[index])) {
      seen += 1;
      if (seen === significantCount) return index + 1;
    }
  }
  return formatted.length;
}

export interface FormattedFieldWithCaret {
  value: string;
  caret: number;
}

/**
 * Formata o valor preservando o cursor pela contagem de caracteres
 * significativos (dígitos para CPF/telefone; alfanuméricos para CREF) antes
 * da posição do cursor. Assim colar, editar no meio, backspace e setas não
 * "pulam" o cursor para o fim.
 */
export function formatFieldWithCaret(
  field: PersonalProfileField,
  rawValue: string,
  rawCaret: number,
): FormattedFieldWithCaret {
  const value = formatPersonalProfileField(field, rawValue);
  const safeCaret = Math.max(0, Math.min(rawCaret, rawValue.length));
  const significantBefore = countSignificant(rawValue.slice(0, safeCaret), field);
  const totalSignificant = countSignificant(value, field);
  const caret = caretPositionForSignificantCount(
    value,
    Math.min(significantBefore, totalSignificant),
    field,
  );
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
  cpf: "Informe os 11 dígitos. Ex.: 123.456.789-00.",
  cref: "Formato regional, ex.: 123456-G/SP.",
  telefone: "Com DDD, ex.: (11) 99999-9999. Aceita +55.",
};
