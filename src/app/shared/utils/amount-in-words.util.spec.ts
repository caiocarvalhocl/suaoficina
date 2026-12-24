import { amountInWords } from "./amount-in-words.util";

describe("amountInWords", () => {
  const cases: [number, string][] = [
    [0, "zero reais"], [0.01, "um centavo"], [0.99, "noventa e nove centavos"],
    [1, "um real"], [1.01, "um real e um centavo"], [2.10, "dois reais e dez centavos"],
    [11, "onze reais"], [100, "cem reais"], [101, "cento e um reais"],
    [999, "novecentos e noventa e nove reais"], [1000, "mil reais"],
    [1001, "mil e um reais"], [1250.50, "mil duzentos e cinquenta reais e cinquenta centavos"],
    [2000, "dois mil reais"], [1000000, "um milhão de reais"],
    [2000000, "dois milhões de reais"], [1000100, "um milhão e cem reais"],
    [999999999.99, "novecentos e noventa e nove milhões novecentos e noventa e nove mil novecentos e noventa e nove reais e noventa e nove centavos"],
  ];
  for (const [amount, words] of cases) {
    it(`writes ${amount} in words`, () => expect(amountInWords(amount)).toBe(words));
  }

  it("rejects out-of-range values", () => {
    expect(() => amountInWords(-1)).toThrowError(RangeError);
    expect(() => amountInWords(1000000000)).toThrowError(RangeError);
    expect(() => amountInWords(NaN)).toThrowError(RangeError);
  });
});

