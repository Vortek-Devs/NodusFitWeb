export type PasswordStrength = {
  score: number;
  label: string;
};

export const MAX_PASSWORD_LENGTH = 128;

export function getPasswordStrength(password: string): PasswordStrength {
  let score = 0;

  if (password.length >= 8) {
    score += 1;
  }
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) {
    score += 1;
  }
  if (/\d/.test(password)) {
    score += 1;
  }
  if (/[^A-Za-z0-9]/.test(password)) {
    score += 1;
  }

  const labels = ["Fraca", "Fraca", "Razoavel", "Boa", "Forte"];

  return { score: Math.max(score, 1), label: labels[score] };
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function validateNewPassword(
  password: string,
  confirmation: string,
): { password?: string; confirmPassword?: string } {
  const errors: { password?: string; confirmPassword?: string } = {};

  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.password = "A senha deve ter no máximo 128 caracteres.";
  } else if (getPasswordStrength(password).score < 2) {
    errors.password =
      "Use ao menos 8 caracteres, com números, símbolos ou letras maiúsculas e minúsculas.";
  }
  if (password !== confirmation) {
    errors.confirmPassword = "As senhas não conferem.";
  }

  return errors;
}
