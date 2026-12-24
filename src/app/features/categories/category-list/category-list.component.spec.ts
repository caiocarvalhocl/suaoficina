import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CategoryListComponent } from './category-list.component';
import { CategoryService, Category } from '../../../core/services/category.service';
import { Page } from '@shared/types/Page';
import { ConfirmationService, MessageService } from 'primeng/api';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideSignedInAs } from '@core/auth/permission.testing';

describe('CategoryListComponent', () => {
  let component: CategoryListComponent;
  let fixture: ComponentFixture<CategoryListComponent>;
  let categoryService: jasmine.SpyObj<CategoryService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;

  const mockPage: Page<Category> = {
    content: [
      { id: 1, name: 'Pneus', active: true },
      { id: 2, name: 'Óleos', active: false },
    ],
    totalElements: 2, totalPages: 1, size: 20, number: 0,
  };

  beforeEach(async () => {
    categoryService = jasmine.createSpyObj('CategoryService', ['findAll', 'toggleStatus', 'delete']);
    confirmationService = jasmine.createSpyObj('ConfirmationService', ['confirm']);
    messageService = jasmine.createSpyObj('MessageService', ['add']);

    categoryService.findAll.and.returnValue(of(mockPage));
    categoryService.toggleStatus.and.returnValue(of({ id: 1, name: 'Pneus', active: false }));

    await TestBed.configureTestingModule({
      imports: [CategoryListComponent],
      providers: [
        provideSignedInAs('ADMIN'),
        provideRouter([]),
        { provide: CategoryService, useValue: categoryService },
        { provide: ConfirmationService, useValue: confirmationService },
        { provide: MessageService, useValue: messageService }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
    .overrideComponent(CategoryListComponent, {
      set: {
        providers: [],
        template: '<div></div>'
      }
    })
    .compileComponents();

    fixture = TestBed.createComponent(CategoryListComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => expect(component).toBeTruthy());

  it('should load categories on init with default filter (empty search, active null)', () => {
    component.ngOnInit();
    expect(categoryService.findAll).toHaveBeenCalledWith(0, 20, '', null);
    expect(component.categories().length).toBe(2);
    expect(component.totalRecords()).toBe(2);
  });

  it('should set loading false after load', () => {
    component.ngOnInit();
    expect(component.loading()).toBeFalse();
  });

  it('should handle load error and show toast', () => {
    categoryService.findAll.and.returnValue(throwError(() => new Error('err')));
    component.ngOnInit();
    expect(component.loading()).toBeFalse();
    expect(messageService.add).toHaveBeenCalled();
  });

  it('should apply filter and reload from page 1', () => {
    component.ngOnInit();
    categoryService.findAll.calls.reset();
    component.onFilter({ search: 'pneu', active: true });
    expect(component.currentFilter).toEqual({ search: 'pneu', active: true });
    expect(categoryService.findAll).toHaveBeenCalledWith(0, 20, 'pneu', true);
  });

  it('should escape category names in confirmations', () => {
    component.confirmToggleStatus({ id: 1, name: '<img src=x>', active: true });
    expect(confirmationService.confirm.calls.mostRecent().args[0].message).toContain('&lt;img src=x&gt;');
  });

  it('should confirm toggle status', () => {
    component.confirmToggleStatus({ id: 1, name: 'Pneus', active: true });
    expect(confirmationService.confirm).toHaveBeenCalled();
  });

  it('should toggle status and reload', () => {
    categoryService.findAll.calls.reset();
    component.toggleStatus({ id: 1, name: 'Pneus', active: true });
    expect(categoryService.toggleStatus).toHaveBeenCalledWith(1);
    expect(messageService.add).toHaveBeenCalled();
    expect(categoryService.findAll).toHaveBeenCalled();
  });

  it('should handle toggle status error', () => {
    categoryService.toggleStatus.and.returnValue(throwError(() => new Error('err')));
    component.toggleStatus({ id: 1, name: 'Pneus', active: true });
    expect(messageService.add).toHaveBeenCalled();
  });

  it("confirms deletion with escaped names and refreshes on success", () => {
    categoryService.delete.and.returnValue(of(void 0));
    component.confirmDelete({ ...mockPage.content[0], name: "<b>" });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.header).toBe("Excluir categoria?");
    expect(confirmation.message).toContain("&lt;b&gt;");
    expect(confirmation.defaultFocus).toBe("reject");
    expect(confirmation.acceptLabel).toBe("Excluir");
    expect(confirmation.rejectLabel).toBe("Cancelar");
    expect(categoryService.delete).not.toHaveBeenCalled();
    categoryService.findAll.calls.reset();
    confirmation.accept?.();
    expect(categoryService.delete).toHaveBeenCalledWith(mockPage.content[0].id!);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: "success", detail: "Categoria excluída com sucesso.",
    }));
    expect(categoryService.findAll).toHaveBeenCalled();
  });

  for (const status of [400, 404, 409, 500]) {
    it(`handles deletion failure with status ${status}`, () => {
    categoryService.delete.and.returnValue(throwError(() => ({ status, error: { message: "API message" } })));
      component.confirmDelete(mockPage.content[0]);
      confirmationService.confirm.calls.mostRecent().args[0].accept?.();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: status === 409 ? "warn" : "error",
        detail: status === 500 ? "Não foi possível excluir a categoria" : "API message",
      }));
    });
  }


  it("returns to the previous page and preserves filters after deletion", () => {
    component.onFilter({ search: "pneu", active: true });
    component.loadCategories({ first: 20, rows: 20 });
    categoryService.delete.and.returnValue(of(void 0));
    categoryService.findAll.and.callFake((page) =>
      of(page === 1 ? { ...mockPage, content: [], totalElements: 20 } : mockPage),
    );
    component.confirmDelete(mockPage.content[0]);
    confirmationService.confirm.calls.mostRecent().args[0].accept?.();
    expect(categoryService.findAll).toHaveBeenCalledWith(1, 20, "pneu", true);
    expect(categoryService.findAll.calls.mostRecent().args).toEqual([0, 20, "pneu", true]);
    expect(component.first()).toBe(0);
  });
});
