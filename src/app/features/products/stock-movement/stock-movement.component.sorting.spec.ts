import { SupplierService } from "@core/services/supplier.service";
import { of as lookupOf } from "rxjs";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { MessageService } from "primeng/api";
import { of } from "rxjs";
import { StockMovementComponent } from "./stock-movement.component";
import { ProductService } from "../../../core/services/product.service";
import { provideSignedInAs } from "@core/auth/permission.testing";

describe("StockMovementComponent history sorting", () => {
  let fixture: ComponentFixture<StockMovementComponent>;
  let productService: jasmine.SpyObj<ProductService>;

  const header = (text: string): HTMLElement =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>("th")).find((th) =>
      th.textContent?.trim().startsWith(text),
    ) as HTMLElement;

  beforeEach(async () => {
    productService = jasmine.createSpyObj<ProductService>("ProductService", [
      "findById",
      "getStockHistory",
    ]);
    productService.findById.and.returnValue(
      of({ id: 1, name: "Óleo 10W40", salePrice: 35, stockQuantity: 50, minimumStock: 10, unit: "UN", active: true }),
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
            createdAt: "2026-01-01T10:00:00",
          },
        ],
        totalElements: 25,
        totalPages: 3,
        size: 10,
        number: 0,
      }),
    );
    await TestBed.configureTestingModule({
      imports: [StockMovementComponent],
      providers: [
        { provide: SupplierService, useValue: { findAllActive: () => lookupOf([]) } },
        provideSignedInAs("ADMIN"),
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
    fixture = TestBed.createComponent(StockMovementComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it("shows the newest movements first", () => {
    expect(header("Data").getAttribute("aria-sort")).toBe("descending");
    expect(productService.getStockHistory.calls.mostRecent().args[3]).toEqual({
      field: "createdAt",
      direction: "desc",
    });
  });

  it("makes only the whitelisted columns sortable", () => {
    const sortable = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll("th"))
      .filter((th) => th.hasAttribute("aria-sort"))
      .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
    expect(sortable).toEqual(["Data", "Tipo", "Qtd", "Anterior", "Novo"]);
    expect(header("Motivo").hasAttribute("aria-sort")).toBeFalse();
    expect(header("Usuário").hasAttribute("aria-sort")).toBeFalse();
  });

  it("sorts on the server when a header is clicked", async () => {
    header("Qtd").click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(productService.getStockHistory.calls.mostRecent().args).toEqual([
      1,
      0,
      10,
      { field: "quantity", direction: "asc" },
    ]);
    header("Qtd").click();
    fixture.detectChanges();
    expect(productService.getStockHistory.calls.mostRecent().args[3]).toEqual({
      field: "quantity",
      direction: "desc",
    });
  });
});
