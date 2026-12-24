const UNITS = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"];
const TEENS = ["dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const TENS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const HUNDREDS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function underThousand(value: number): string {
  if (value === 100) return "cem";
  const remainder = value % 100;
  const tens = remainder >= 10 && remainder < 20
    ? TEENS[remainder - 10]
    : [TENS[Math.floor(remainder / 10)], UNITS[remainder % 10]].filter(Boolean).join(" e ");
  return [HUNDREDS[Math.floor(value / 100)], tens].filter(Boolean).join(" e ");
}

function integerInWords(value: number): string {
  if (!value) return "zero";
  const millions = Math.floor(value / 1000000);
  const thousands = Math.floor(value / 1000) % 1000;
  const units = value % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? "um milhão" : `${underThousand(millions)} milhões`);
  if (thousands) parts.push(thousands === 1 ? "mil" : `${underThousand(thousands)} mil`);
  if (units) {
    const separator = units < 100 || units % 100 === 0 ? " e " : " ";
    return parts.length ? parts.join(" ") + separator + underThousand(units) : underThousand(units);
  }
  return parts.length === 2 && (thousands < 100 || thousands % 100 === 0)
    ? parts.join(" e ") : parts.join(" ");
}

export function amountInWords(amount: number): string {
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || cents < 0 || cents > 99999999999) throw new RangeError("Valor fora do intervalo");
  const reais = Math.floor(cents / 100);
  const fraction = cents % 100;
  const parts: string[] = [];
  if (reais || !fraction) {
    const currency = reais === 1 ? "real" : reais > 0 && reais % 1000000 === 0 ? "de reais" : "reais";
    parts.push(`${integerInWords(reais)} ${currency}`);
  }
  if (fraction) parts.push(`${integerInWords(fraction)} ${fraction === 1 ? "centavo" : "centavos"}`);
  return parts.join(" e ");
}

