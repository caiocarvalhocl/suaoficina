import { buildWhatsAppLink } from "./whatsapp.util";

describe("buildWhatsAppLink", () => {
  it("normalizes Brazilian landlines and mobile numbers", () => {
    for (const phone of ["(11) 98888-1001", "+55 11 98888-1001", "011988881001", "05511988881001"]) {
      expect(buildWhatsAppLink(phone, "Olá")).toBe("https://wa.me/5511988881001?text=Ol%C3%A1");
    }
    expect(buildWhatsAppLink("11 3333-4444", "")).toBe("https://wa.me/551133334444?text=");
    expect(buildWhatsAppLink("55 3333-4444", "")).toBe("https://wa.me/555533334444?text=");
  });

  it("rejects missing or invalid phones", () => {
    for (const phone of [null, undefined, "", "123", "11988881001111", "00000000000", "+1 800 123 45678"]) {
      expect(buildWhatsAppLink(phone, "test")).toBeNull();
    }
  });

  it("encodes the message and embedded link", () => {
    const message = "Orçamento & OS #1: https://example.com/?a=b";
    expect(buildWhatsAppLink("11988881001", message)).toBe("https://wa.me/5511988881001?text=" + encodeURIComponent(message));
  });
});
