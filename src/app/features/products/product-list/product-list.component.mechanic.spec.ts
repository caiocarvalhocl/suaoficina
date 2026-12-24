import { ExportService } from "@core/services/export.service";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { ProductListComponent } from "./product-list.component";
import { Product, ProductService } from "../../../core/services/product.service";
import { CategoryService } from "../../../core/services/category.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

describe("ProductListComponent by role", () => {
  const product: Product = {
    id: 1,
    name: "Filtro de óleo",
    costPrice: 10,
    salePrice: 25,
    stockQuantity: 8,
    minimumStock: 2,
    unit: "UN",
    active: true,
    lowStock: false,
  };
  const page: Page<Product> = {
    content: [product],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  const render = async (role: UserRole): Promise<HTMLElement> => {
    const productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "findAll",
      "countLowStock",
    ]);
    productService.findAll.and.returnValue(of(page));
    productService.countLowStock.and.returnValue(of({ count: 0 }));
    const categoryService = jasmine.createSpyObj<CategoryService>("CategoryService", ["findAll"]);
    categoryService.findAll.and.returnValue(
      of({ content: [], totalElements: 0, totalPages: 1, size: 100, number: 0 }),
    );
    await TestBed.configureTestingModule({
      imports: [ProductListComponent],
      providers: [
        provideSignedInAs(role),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: ProductService, useValue: productService },
        { provide: CategoryService, useValue: categoryService },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<ProductListComponent> = TestBed.createComponent(ProductListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("shows the cost, the edit actions and the stock movement to an operator", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector("thead")?.textContent).toContain("Preço Custo");
    expect(view.querySelector('a[href="/products/new"]')).not.toBeNull();
    expect(view.querySelector('tbody a[href="/products/1"]')).not.toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).not.toBeNull();
    expect(view.querySelector('tbody a[aria-label="Movimentar Estoque"]')).not.toBeNull();
  });

  it("hides the cost and every write action from a mechanic", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("tbody")?.textContent).toContain("Filtro de óleo");
    expect(view.querySelector("thead")?.textContent).not.toContain("Preço Custo");
    expect(view.querySelector("tbody")?.textContent).not.toContain("10,00");
    expect(view.querySelector('a[href="/products/new"]')).toBeNull();
    expect(view.querySelector('tbody a[href="/products/1"]')).toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).toBeNull();
    expect(view.querySelector('tbody button[aria-label="Desativar"]')).toBeNull();
  });

  it("lets a mechanic only read the stock history", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector('tbody a[aria-label="Movimentar Estoque"]')).toBeNull();
    expect(view.querySelector('tbody a[aria-label="Ver Histórico de Estoque"]')).not.toBeNull();
  });

  it("never offers the cost as a sort column, not even to an administrator", async () => {
    const view = await render("ADMIN");
    const sortable = Array.from(view.querySelectorAll("thead th"))
      .filter((th) => th.hasAttribute("aria-sort"))
      .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
    expect(sortable).toEqual(["Produto", "Categoria", "Preço Venda", "Estoque", "Status"]);
  });

  it("sorts a mechanic's list by the same columns, without the cost column", async () => {
    const view = await render("MECANICO");
    const headers = Array.from(view.querySelectorAll("thead th")).map((th) =>
      th.textContent?.trim().replace(/\s+/g, " "),
    );
    expect(headers).toEqual(["Produto", "Categoria", "Preço Venda", "Estoque", "Status", "Ações"]);
  });

  it("lets a mechanic use the filters of the list", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("app-table-filter")).not.toBeNull();
    expect(view.querySelector("app-filter-panel #movement-type-filter")).not.toBeNull();
    expect(view.querySelector("app-filter-panel #category-filter")).not.toBeNull();
  });
  it("does not export product costs for a mechanic", async () => {
    const view = await render("MECANICO");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 1, done: true, warning: "" }));
    view.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    expect(exporter.calls.mostRecent().args[2].map(column => column.header)).not.toContain("Preço custo");
  });
});
