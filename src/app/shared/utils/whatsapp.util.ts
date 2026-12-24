export function buildWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  const national = digits.replace(/^0(?=(?:55)?\d{10,11}$)/, "").replace(/^55(?=\d{10,11}$)/, "");
  if (!/^[1-9][0-9][0-9]{8,9}$/.test(national) || national[1] === "0") return null;
  return `https://wa.me/55${national}?text=${encodeURIComponent(message)}`;
}
