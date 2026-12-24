describe("Demo: authentication and profiles", () => {
  const signIn = (profile: string) => {
    cy.visit("/login");
    cy.contains("button.demo-account", profile).click();
    cy.get("button.btn-login").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
  };

  it("rejects wrong credentials", () => {
    cy.visit("/login");
    cy.get("#email").type("demo@suaoficina.example");
    cy.get("#password").type("senha-errada-123");
    cy.get("button.btn-login").click();
    cy.contains("E-mail ou senha incorretos").should("be.visible");
    cy.location("pathname").should("eq", "/login");
  });

  it("shows every area to the administrator", () => {
    signIn("Administrador");
    ["Clientes", "Faturamento", "Usuários", "Auditoria", "Oficina"].forEach((label) => {
      cy.contains(".layout-menu a, nav a", label).should("exist");
    });
  });

  it("hides administration areas from the operator", () => {
    signIn("Operador");
    cy.contains(".layout-menu a, nav a", "Clientes").should("exist");
    cy.contains(".layout-menu a, nav a", "Auditoria").should("not.exist");
    cy.contains(".layout-menu a, nav a", "Usuários").should("not.exist");
  });

  it("hides clients from the mechanic", () => {
    signIn("Mecânico");
    cy.contains(".layout-menu a, nav a", "Clientes").should("not.exist");
    cy.contains(".layout-menu a, nav a", "Auditoria").should("not.exist");
  });

  it("restores the session after a page reload", () => {
    signIn("Administrador");
    cy.reload();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/dashboard");
    cy.contains(".layout-menu a, nav a", "Clientes").should("exist");
  });

  it("signs out and blocks private routes afterwards", () => {
    signIn("Administrador");
    cy.get(".sidebar-user").click();
    cy.contains(".p-menuitem-link", "Sair").click();
    cy.location("pathname", { timeout: 10000 }).should("eq", "/login");
    cy.visit("/users");
    cy.location("pathname").should("eq", "/login");
  });
});
