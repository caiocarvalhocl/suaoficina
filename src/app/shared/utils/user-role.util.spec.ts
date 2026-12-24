import {
  USER_ROLE_OPTIONS,
  roleLabel,
  roleSeverity,
} from "./user-role.util";

describe("user role helpers", () => {
  it("labels every role in Portuguese", () => {
    expect(roleLabel("ADMIN")).toBe("Administrador");
    expect(roleLabel("OPERADOR")).toBe("Operador");
    expect(roleLabel("MECANICO")).toBe("Mecânico");
  });

  it("falls back to the raw value for an unknown role", () => {
    expect(roleLabel("OUTRO")).toBe("OUTRO");
    expect(roleSeverity("OUTRO")).toBe("info");
  });

  it("gives each role its own severity", () => {
    expect(roleSeverity("ADMIN")).toBe("danger");
    expect(roleSeverity("OPERADOR")).toBe("info");
    expect(roleSeverity("MECANICO")).toBe("warning");
  });

  it("offers the three roles in the user form", () => {
    expect(USER_ROLE_OPTIONS).toEqual([
      { label: "Administrador", value: "ADMIN" },
      { label: "Operador", value: "OPERADOR" },
      { label: "Mecânico", value: "MECANICO" },
    ]);
  });
});
