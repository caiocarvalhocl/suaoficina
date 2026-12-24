import { passwordError } from "./password-policy.util";

describe("passwordError", () => {
  it("enforces required text, length, bytes and identity", () => {
    expect(passwordError("")).toBe("A nova senha é obrigatória");
    expect(passwordError("short")).toBe("A nova senha deve ter entre 10 e 72 caracteres");
    expect(passwordError("é".repeat(40))).toBe("A nova senha deve ter no máximo 72 bytes");
    expect(passwordError("same-password", undefined, "same-password")).toBe("A nova senha deve ser diferente da atual");
    expect(passwordError("USER@EMAIL.COM", "user@email.com")).toBe("A nova senha deve ser diferente do e-mail.");
    expect(passwordError("simple password")).toBeNull();
  });
});
