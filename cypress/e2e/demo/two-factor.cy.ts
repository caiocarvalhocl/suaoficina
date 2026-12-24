describe("Demo: two-factor authentication", () => {
  it("opens the activation dialog with a QR code", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.visit("/myprofile");
    cy.contains("Verificação em duas etapas").should("be.visible");
    cy.contains("button", "Ativar").click();
    cy.get(".p-dialog").should("be.visible");
    cy.get(".p-dialog img, .p-dialog canvas").should("exist");
  });
});
