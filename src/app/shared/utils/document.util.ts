export const PHONE_MASK = "(99) 99999-9999";
export const CPF_MASK = "999.999.999-99";
export const CNPJ_MASK = "99.999.999/9999-99";

export function documentDigits(value: string): string {
  return value.replace(/[./ -]/g, "").replace(/[a-z]/g, (character) => character.toUpperCase());
}

export function formatDocument(value: string): string {
  const digits = documentDigits(value);
  const mask = digits.length > 11 || /[A-Z]/.test(digits) ? CNPJ_MASK : CPF_MASK;
  let result = "";
  let index = 0;
  for (const character of mask) {
    if (index >= digits.length) break;
    result += character === "9" ? digits[index++] : character;
  }
  return result;
}

export function documentCheckDigit(digits: string, weights: readonly number[]): number {
  const sum = weights.reduce((total, weight, index) => total + (digits.charCodeAt(index) - 48) * weight, 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

function hasValidDigits(digits: string, firstWeights: readonly number[], secondWeights: readonly number[]): boolean {
  return documentCheckDigit(digits, firstWeights) === Number(digits[digits.length - 2])
    && documentCheckDigit(digits, secondWeights) === Number(digits[digits.length - 1]);
}

export function isValidCpf(value: string): boolean {
  const digits = documentDigits(value);
  return /^\d{11}$/.test(digits) && !/^(\d)\1+$/.test(digits)
    && hasValidDigits(digits, [10, 9, 8, 7, 6, 5, 4, 3, 2], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
}

export function isValidCnpj(value: string): boolean {
  const digits = documentDigits(value);
  return /^[A-Z0-9]{12}\d{2}$/.test(digits) && !/^([A-Z0-9])\1{11}/.test(digits)
    && hasValidDigits(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
}

export function isValidDocument(value: string): boolean {
  return isValidCpf(value) || isValidCnpj(value);
}

