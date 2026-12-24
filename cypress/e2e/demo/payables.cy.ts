describe("Demo: contas a pagar", () => {
  it("cria uma conta, paga e filtra atrasadas", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname").should("eq", "/dashboard");
    cy.visit("/payables/new");
    cy.get("[formControlName=description]").clear().type("Conta Cypress");
    cy.get("[formControlName=amount]").clear().type("125");
    cy.get("[formControlName=dueDate]").clear().type("2025-01-01");
    cy.contains("button", "Salvar").click();
    cy.contains("tr", "Conta Cypress").contains("a", "Editar").click();
    cy.contains("button", "Registrar pagamento").click();
    cy.get(".p-dialog").should("be.visible").within(() => {
      cy.contains("button", "Confirmar pagamento").click();
    });
    cy.get(".p-dialog").should("not.exist");
    cy.contains("Situação: Paga").should("be.visible");
    cy.contains("a", "Voltar").click();
    cy.get("[formControlName=overdue]").check();
    cy.contains("button", "Aplicar").click();
    cy.contains("td", "Energia elétrica").should("be.visible");
    cy.contains("td", "Conta Cypress").should("not.exist");
  });
});
