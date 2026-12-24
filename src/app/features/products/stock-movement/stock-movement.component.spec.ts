import { SupplierService } from "@core/services/supplier.service";
import { of as lookupOf } from "rxjs";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StockMovementComponent } from './stock-movement.component';
import { ProductService, StockMovement, Page } from '../../../core/services/product.service';
import { MessageService } from 'primeng/api';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideSignedInAs } from '@core/auth/permission.testing';

describe('StockMovementComponent', () => {
  let component: StockMovementComponent;
  let fixture: ComponentFixture<StockMovementComponent>;
  let productService: jasmine.SpyObj<ProductService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let router: jasmine.SpyObj<Router>;

  const mockProduct = { id: 1, name: 'Óleo 10W40', salePrice: 35, stockQuantity: 50, minimumStock: 10 };
  const mockMovements: Page<StockMovement> = {
    content: [{ id: 1, type: 'IN', quantity: 10, reason: 'Compra', createdAt: '2024-01-01' }],
    totalElements: 1, totalPages: 1, size: 10, number: 0
  };

  function buildRoute(params: Record<string, string> = {}) {
    return { snapshot: { paramMap: convertToParamMap(params), params } };
  }

  function setup(params: Record<string, string> = {}) {
    TestBed.overrideProvider(ActivatedRoute, { useValue: buildRoute(params) });
    fixture = TestBed.createComponent(StockMovementComponent);
    component = fixture.componentInstance;
  }

  beforeEach(async () => {
    productService = jasmine.createSpyObj('ProductService', ['findById', 'getStockHistory', 'addStockMovement']);
    messageService = jasmine.createSpyObj('MessageService', ['add']);
    router = jasmine.createSpyObj('Router', ['navigate']);

    productService.findById.and.returnValue(of(mockProduct));
    productService.getStockHistory.and.returnValue(of(mockMovements));
    productService.addStockMovement.and.returnValue(of({ type: "IN", quantity: 1 }));

    await TestBed.configureTestingModule({
      imports: [StockMovementComponent],
      providers: [
        { provide: SupplierService, useValue: { findAllActive: () => lookupOf([]) } },
        provideSignedInAs('ADMIN'),
        provideRouter([]),
        { provide: ProductService, useValue: productService },
        { provide: MessageService, useValue: messageService },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: buildRoute() }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
    .overrideComponent(StockMovementComponent, {
      set: {
        providers: [],
        template: '<div></div>'
      }
    })
    .compileComponents();
  });

  describe('with product id', () => {
    beforeEach(() => setup({ id: '1' }));

    it('should create', () => expect(component).toBeTruthy());
    it("includes purchase data only for entries and clears it on type changes", () => {
      component.ngOnInit();
      component.supplierId = 4;
      component.unitCost = 25;
      component.invoiceNumber = "NF-123";
      component.onSubmit();
      expect(productService.addStockMovement).toHaveBeenCalledWith(1, jasmine.objectContaining({
        type: "IN", supplierId: 4, unitCost: 25, invoiceNumber: "NF-123",
      }));
      component.supplierId = 4;
      component.unitCost = 25;
      component.invoiceNumber = "NF-123";
      component.movementType = "OUT";
      expect(component.supplierId).toBeUndefined();
      expect(component.unitCost).toBeUndefined();
      expect(component.invoiceNumber).toBe("");
      component.onSubmit();
      expect(productService.addStockMovement.calls.mostRecent().args[1]).toEqual({
        type: "OUT", quantity: 1, reason: "",
      });
    });


    it('should load product and movements on init', () => {
      component.ngOnInit();
      expect(productService.findById).toHaveBeenCalledWith(1);
      expect(productService.getStockHistory).toHaveBeenCalledWith(1, 0, 10, { field: 'createdAt', direction: 'desc' });
      expect(component.product?.name).toBe('Óleo 10W40');
      expect(component.movements().length).toBe(1);
    });

    it('should sort the history on the server by the clicked column and keep it while paging', () => {
      component.ngOnInit();
      productService.getStockHistory.calls.reset();
      component.loadMovements(1, { first: 0, rows: 10, sortField: 'quantity', sortOrder: -1 });
      expect(productService.getStockHistory).toHaveBeenCalledWith(1, 0, 10, { field: 'quantity', direction: 'desc' });
      component.loadMovements(1, { first: 10, rows: 10 });
      expect(productService.getStockHistory).toHaveBeenCalledWith(1, 1, 10, { field: 'quantity', direction: 'desc' });
    });

    it('should ignore a sort field outside the whitelist', () => {
      component.ngOnInit();
      productService.getStockHistory.calls.reset();
      component.loadMovements(1, { first: 0, rows: 10, sortField: 'reason', sortOrder: 1 });
      expect(productService.getStockHistory).toHaveBeenCalledWith(1, 0, 10, { field: 'createdAt', direction: 'desc' });
    });

    it('should handle product load error', () => {
      productService.findById.and.returnValue(throwError(() => new Error('err')));
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(['/products']);
    });

    it('should warn if quantity is zero on submit', () => {
      component.ngOnInit();
      component.quantity = 0;
      component.onSubmit();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'warn' }));
    });

    it('should add stock movement', () => {
      component.ngOnInit();
      component.movementType = 'IN';
      component.quantity = 5;
      component.reason = 'Compra';
      component.onSubmit();
      expect(productService.addStockMovement).toHaveBeenCalledWith(1, { type: 'IN', quantity: 5, reason: 'Compra' });
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
      expect(component.quantity).toBe(1);
      expect(component.reason).toBe('');
    });

    it("notifies the weighted average cost returned by the API", () => {
      component.ngOnInit();
      component.unitCost = 25;
      productService.addStockMovement.and.returnValue(of({ type: "IN", quantity: 1, costPriceAfter: 22.5 }));
      component.onSubmit();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: "info", detail: jasmine.stringMatching(/Custo médio do produto atualizado para R\$\s22,50/),
      }));
      expect(productService.findById).toHaveBeenCalledTimes(2);
    });

    it('should handle add movement error', () => {
      productService.addStockMovement.and.returnValue(throwError(() => ({ error: { message: 'Estoque insuficiente' } })));
      component.ngOnInit();
      component.quantity = 5;
      component.onSubmit();
      expect(component.saving()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });
  });

  describe('without product id', () => {
    beforeEach(() => setup({}));

    it('should navigate to products if no id', () => {
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(['/products']);
    });
  });

  describe('helper methods', () => {
    beforeEach(() => setup({ id: '1' }));

    it('should return correct type severity', () => {
      expect(component.getTypeSeverity('IN')).toBe('success');
      expect(component.getTypeSeverity('OUT')).toBe('danger');
      expect(component.getTypeSeverity('ADJUSTMENT')).toBe('info');
    });

    it('should return correct type label', () => {
      expect(component.getTypeLabel('IN')).toBe('Entrada');
      expect(component.getTypeLabel('OUT')).toBe('Saída');
      expect(component.getTypeLabel('ADJUSTMENT')).toBe('Ajuste');
    });
  });
});
