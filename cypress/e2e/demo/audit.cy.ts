describe("Demo: audit trail", () => {
  it("lists audit events for the administrator and records new actions", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.visit("/audit");
    cy.contains("h2, h1", "Auditoria").should("be.visible");
    cy.get("table tbody tr").its("length").should("be.greaterThan", 5);
    cy.contains("td", "Login realizado").should("exist");
  });

  it("blocks the audit screen for the operator", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Operador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.visit("/audit");
    cy.location("pathname").should("not.eq", "/audit");
  });
});
