import { escapeHtml } from "./escape-html.util";

describe("escapeHtml", () => {
  it("escapes all HTML special characters", () => {
    expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#39;");
  });

  it("preserves plain text and empty strings", () => {
    expect(escapeHtml("João Silva")).toBe("João Silva");
    expect(escapeHtml("")).toBe("");
  });

  it("escapes existing entity text", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });
});
