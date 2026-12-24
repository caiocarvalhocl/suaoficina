describe("Demo: agenda", () => {
  it("exibe a semana e entregas atrasadas e avança o período", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname").should("eq", "/dashboard");
    cy.visit("/agenda");
    cy.get(".agenda-grid section.day-column").should("have.length", 7);
    cy.get(".overdue .order-card").should("be.visible");
    cy.get(".agenda-toolbar strong").invoke("text").then(period => {
      cy.get("button[aria-label='Próximo período']").click();
      cy.get(".agenda-toolbar strong").should("not.have.text", period);
      cy.get(".agenda-grid section.day-column").should("have.length", 7);
    });
  });
});
