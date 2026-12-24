describe("Demo: vendas de balcão", () => {
  it("finaliza e cancela uma venda com dois pagamentos", () => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname").should("eq", "/dashboard");
    cy.visit("/sales/new");
    cy.get("#product").clear().type("Óleo");
    cy.get(".p-autocomplete-item").first().should("be.visible").click();
    cy.get("#amount-0").clear().type("10");
    cy.contains("button", "Adicionar pagamento").click();
    cy.get("p-dropdown").last().find(".p-dropdown").click();
    cy.contains(".p-dropdown-item", "Pix", { matchCase: false }).click();
    cy.get("button:contains('Preencher restante')").last().click();
    cy.get("#amount-0").invoke("val").should("match", /10,00/);
    cy.get("#amount-1").invoke("val").should("match", /29,90/);
    cy.contains("button", "Finalizar venda").click();
    cy.contains("h1", "Detalhes da venda").should("be.visible");
    cy.contains("button", "Cancelar venda").click();
    cy.get(".p-dialog").should("be.visible").within(() => {
      cy.get("#cancelReason").clear().type("Venda de teste cancelada");
      cy.contains("button", "Confirmar cancelamento").click();
    });
    cy.get(".p-dialog").should("not.exist");
    cy.contains("Venda de teste cancelada").should("be.visible");
    cy.contains("Estornado").should("be.visible");
  });
});
