import { auditEventLabel } from "./audit-event.util";

describe("auditEventLabel", () => {
  it("localizes known events and preserves unknown event names", () => {
    expect(auditEventLabel("LOGIN_SUCCESS")).toBe("Login realizado");
    expect(auditEventLabel("NEW_EVENT")).toBe("NEW_EVENT");
  });
});
