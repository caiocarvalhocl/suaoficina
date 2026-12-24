export function passwordError(password: string, email?: string, current?: string): string | null {
  if (!password.trim()) return "A nova senha é obrigatória";
  if (password.length < 10 || password.length > 72) return "A nova senha deve ter entre 10 e 72 caracteres";
  if (new TextEncoder().encode(password).length > 72) return "A nova senha deve ter no máximo 72 bytes";
  if (password === current) return "A nova senha deve ser diferente da atual";
  if (email && password.toLowerCase() === email.toLowerCase()) return "A nova senha deve ser diferente do e-mail.";
  return null;
}
