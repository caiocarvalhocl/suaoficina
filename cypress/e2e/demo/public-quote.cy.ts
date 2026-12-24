describe("Demo: public quote page", () => {
  it("shows the quote without signing in and records the approval", () => {
    cy.visit("/orcamento/demo-1");
    cy.contains("Orçamento da OS #1").should("be.visible");
    cy.contains("Aprovar orçamento").should("be.visible");
    cy.contains("button", "Aprovar orçamento").click();
    cy.contains("Orçamento aprovado. A oficina foi avisada.").should("be.visible");
    cy.contains("button", "Aprovar orçamento").should("not.exist");
  });

  it("lets the client reject with a reason", () => {
    cy.visit("/orcamento/demo-2");
    cy.contains("button", "Recusar").click();
    cy.get("textarea").type("Valor acima do esperado");
    cy.contains("button", /^(Confirmar recusa|Recusar)$/).last().click();
    cy.contains("Orçamento recusado. A oficina foi avisada.").should("be.visible");
  });

  it("shows a friendly message for an unknown link", () => {
    cy.visit("/orcamento/link-que-nao-existe");
    cy.contains("Este link é inválido ou expirou").should("be.visible");
  });
});
