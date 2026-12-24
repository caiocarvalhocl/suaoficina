import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { ProductListComponent } from "./product-list.component";
import { Product, ProductService } from "../../../core/services/product.service";
import { CategoryService } from "../../../core/services/category.service";
import { Page } from "@shared/types/Page";
import { provideSignedInAs } from '@core/auth/permission.testing';

describe("ProductListComponent pt-BR rendering", () => {
  let fixture: ComponentFixture<ProductListComponent>;

  const product: Product = {
    id: 1,
    name: "Kit relação",
    costPrice: 1000.5,
    salePrice: 1250,
    stockQuantity: 12500,
    minimumStock: 10,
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

  beforeEach(async () => {
    const productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "findAll",
      "countLowStock",
      "toggleStatus",
    ]);
    productService.findAll.and.returnValue(of(page));
    productService.countLowStock.and.returnValue(of({ count: 1500 }));
    const categoryService = jasmine.createSpyObj<CategoryService>("CategoryService", ["findAll"]);
    categoryService.findAll.and.returnValue(
      of({ content: [], totalElements: 0, totalPages: 1, size: 100, number: 0 }),
    );

    await TestBed.configureTestingModule({
      imports: [ProductListComponent],
      providers: [
        provideSignedInAs('ADMIN'),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: ProductService, useValue: productService },
        { provide: CategoryService, useValue: categoryService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it("renders prices as Brazilian currency", () => {
    const row = fixture.nativeElement.querySelector("tbody tr") as HTMLElement;
    const text = row.textContent ?? "";
    expect(text).toContain("R$\u00a01.000,50");
    expect(text).toContain("R$\u00a01.250,00");
    expect(text).not.toContain("1,250.00");
  });

  it("renders stock quantities with thousands separators", () => {
    const row = fixture.nativeElement.querySelector("tbody tr") as HTMLElement;
    expect(row.textContent).toContain("12.500 UN");
  });

  it("renders the low stock alert count with thousands separators", () => {
    const alert = fixture.nativeElement.querySelector(".low-stock-alert") as HTMLElement;
    expect(alert.textContent).toContain("1.500 produto(s) com estoque baixo");
  });
});
