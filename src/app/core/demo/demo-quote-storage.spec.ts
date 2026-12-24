import { DemoBackend } from "./demo-backend";
import { DemoQuoteStorage } from "./demo-quote-storage";

describe("DemoQuoteStorage", () => {
  it("shares a decision across demo backend instances", async () => {
    const storage = new DemoQuoteStorage();
    const path = `/public/quotes/demo-${crypto.randomUUID()}`;
    const backend = new DemoBackend();
    const request = { method: "GET", path, params: {}, body: null };
    expect((await storage.handle(backend, request)).status).toBe(200);
    const decision = await storage.handle(backend, { ...request, method: "POST", path: path + "/approve" });
    expect(decision.status).toBe(200);
    const restored = await storage.handle(new DemoBackend(), request);
    expect(restored.body).toEqual(jasmine.objectContaining({ decision: "APPROVED" }));
  });
});
