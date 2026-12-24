describe("Demo: clients and documents", () => {
  beforeEach(() => {
    cy.visit("/login");
    cy.contains("button.demo-account", "Administrador").click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.visit("/clients/new");
  });

  it("rejects a CPF with wrong check digits", () => {
    cy.get("#name").type("Cliente Teste CPF");
    cy.get("#documentNumber").type("11144477700");
    cy.get("#name").click();
    cy.contains("CPF ou CNPJ inválido").should("be.visible");
  });

  it("accepts and formats an alphanumeric CNPJ in upper case", () => {
    cy.get("#name").type("Empresa Alfanumerica");
    cy.get("#documentType").select("CNPJ");
    cy.get("#documentNumber").type("12abc34501de35");
    cy.get("#documentNumber").should("have.value", "12.ABC.345/01DE-35");
    cy.get("#name").click();
    cy.contains("CPF ou CNPJ inválido").should("not.exist");
  });

  it("creates a client and shows it in the list", () => {
    cy.get("#name").type("Cliente Cypress Demo");
    cy.get("#documentNumber").type("11144477735");
    cy.contains("button", "Salvar").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/clients");
    cy.get("input[placeholder^=\"Buscar\"]").type("Cliente Cypress Demo");
    cy.contains("td", "Cliente Cypress Demo").should("be.visible");
  });
});
