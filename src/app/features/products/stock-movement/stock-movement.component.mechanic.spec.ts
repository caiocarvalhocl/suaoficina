import { SupplierService } from "@core/services/supplier.service";
import { of as lookupOf } from "rxjs";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { MessageService } from "primeng/api";
import { of } from "rxjs";
import { StockMovementComponent } from "./stock-movement.component";
import { ProductService } from "../../../core/services/product.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";

describe("StockMovementComponent by role", () => {
  const render = async (role: UserRole): Promise<HTMLElement> => {
    const productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "findById",
      "getStockHistory",
    ]);
    productService.findById.and.returnValue(
      of({
        id: 1,
        name: "Óleo 10W40",
        salePrice: 35,
        stockQuantity: 50,
        minimumStock: 10,
        unit: "UN",
        active: true,
      }),
    );
    productService.getStockHistory.and.returnValue(
      of({
        content: [
          {
            id: 1,
            productId: 1,
            type: "IN",
            quantity: 10,
            previousQuantity: 0,
            newQuantity: 10,
            reason: "Compra",
            supplierName: "Fornecedor teste",
            unitCost: 20,
            costPriceBefore: 15,
            costPriceAfter: 18,
            invoiceNumber: "NF-123",
            createdAt: "2026-01-01T10:00:00",
          },
        ],
        totalElements: 1,
        totalPages: 1,
        size: 10,
        number: 0,
      }),
    );
    await TestBed.configureTestingModule({
      imports: [StockMovementComponent],
      providers: [
        { provide: SupplierService, useValue: { findAllActive: () => lookupOf([]) } },
        provideSignedInAs(role),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        { provide: ProductService, useValue: productService },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: "1" }) } },
        },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<StockMovementComponent> = TestBed.createComponent(StockMovementComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("shows the movement form to an operator", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector("form")).not.toBeNull();
    expect(view.textContent).toContain("Fornecedor teste");
    expect(view.textContent).toContain("NF-123");
    expect(view.textContent).toContain("Custo antes → depois");
    expect(view.textContent).toContain("Atualiza o custo médio do produto");
    expect(view.querySelector(".content-grid")?.classList).not.toContain("history-only");
  });

  it("shows only the history to a mechanic", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("form")).toBeNull();
    expect(view.textContent).not.toContain("Fornecedor teste");
    expect(view.textContent).not.toContain("NF-123");
    expect(view.textContent).not.toContain("Custo antes → depois");
    expect(view.textContent).not.toContain("Registrar Movimentação");
    expect(view.textContent).toContain("Consulte o histórico de movimentações");
    expect(view.textContent).toContain("Histórico de Movimentações");
    expect(view.querySelector("tbody")?.textContent).toContain("Compra");
    expect(view.querySelector(".content-grid")?.classList).toContain("history-only");
  });
});
