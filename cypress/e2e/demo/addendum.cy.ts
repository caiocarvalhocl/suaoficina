describe("Demo: order addendum", () => {
  beforeEach(() => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.visit("/service-orders/new");
    cy.selectAutocomplete("client", "Carlos", "Carlos Almeida");
    cy.get('p-dropdown[name="vehicleId"]').should("not.have.class", "p-disabled");
    cy.get("p-dropdown[name=\"vehicleId\"] .p-dropdown").click();
    cy.get(".p-dropdown-panel li.p-dropdown-item", { timeout: 10000 }).contains("ABC1D23").click();
    cy.contains("button", "Adicionar Item").click();
    cy.get(".p-dialog").should("be.visible");
    cy.get("#itemDescription").clear().type("Revisão Cypress");
    cy.get("input#itemQty").clear().type("1");
    cy.get("input#itemPrice").clear().type("100");
    cy.contains(".p-dialog-footer button", "Adicionar").click();
    cy.get(".p-dialog").should("not.exist");
    cy.contains("button", "Criar Orçamento").click();
    cy.location("pathname", { timeout: 10000 }).should("match", /\/service-orders\/\d+$/);
    cy.contains("button", "Aprovar orçamento").click();
    cy.confirmDialogAccept();
    cy.contains("p-tag", "Aberta").should("exist");
    cy.contains("button", "Iniciar").click();
    cy.confirmDialogAccept();
    cy.contains("p-tag", "Em Andamento").should("exist");
    cy.contains("button", "Adicionar Item").click();
    cy.get(".p-dialog").should("be.visible");
    cy.selectDropdownByName("itemType", "Peça");
    cy.selectAutocomplete("product", "Graxa", "Graxa de corrente");
    cy.contains(".p-dialog-footer button", "Adicionar").click();
    cy.get(".p-dialog").should("not.exist");
    cy.contains("p-tag", "Aguardando aprovação").should("be.visible");
    cy.get('section[aria-label="Aditivo pendente"]').should("be.visible");
  });

  it("approves the addendum at the counter", () => {
    cy.contains("button", "Aprovar aditivo").click();
    cy.confirmDialogAccept();
    cy.get('section[aria-label="Aditivo pendente"]').should("not.exist");
    cy.contains("p-tag", "Aguardando aprovação").should("not.exist");
    cy.contains("p-tag", "Em Andamento").should("exist");
  });

  it("approves the addendum through the public link", () => {
    cy.location("pathname").then(orderPath => {
      cy.contains("button", "Enviar aditivo ao cliente").click();
      cy.confirmDialogAccept();
      cy.get("#quoteLink").invoke("val").then(link => {
        cy.visit(String(link));
      });
      cy.contains("button", "Aprovar aditivo").click();
      cy.contains("Aditivo aprovado. A oficina foi avisada.").should("be.visible");
      cy.visit(orderPath);
      cy.contains("p-tag", "Em Andamento").should("exist");
      cy.get('section[aria-label="Aditivo pendente"]').should("not.exist");
    });
  });
});
