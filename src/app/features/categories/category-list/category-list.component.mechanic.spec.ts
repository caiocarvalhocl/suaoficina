import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of } from "rxjs";
import { CategoryListComponent } from "./category-list.component";
import { Category, CategoryService } from "../../../core/services/category.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

describe("CategoryListComponent by role", () => {
  const page: Page<Category> = {
    content: [{ id: 1, name: "Freios", active: true } as Category],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  const render = async (role: UserRole): Promise<HTMLElement> => {
    const categoryService = jasmine.createSpyObj<CategoryService>("CategoryService", ["findAll"]);
    categoryService.findAll.and.returnValue(of(page));
    await TestBed.configureTestingModule({
      imports: [CategoryListComponent],
      providers: [
        provideSignedInAs(role),
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
        { provide: CategoryService, useValue: categoryService },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<CategoryListComponent> = TestBed.createComponent(CategoryListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("offers creating and editing to an operator", async () => {
    const view = await render("OPERADOR");
    expect(view.querySelector('a[href="/categories/new"]')).not.toBeNull();
    expect(view.querySelector('tbody a[href="/categories/1"]')).not.toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).not.toBeNull();
  });

  it("is read only for a mechanic", async () => {
    const view = await render("MECANICO");
    expect(view.querySelector("tbody")?.textContent).toContain("Freios");
    expect(view.querySelector('a[href="/categories/new"]')).toBeNull();
    expect(view.querySelector('tbody a[href="/categories/1"]')).toBeNull();
    expect(view.querySelector('tbody button[aria-label="Excluir"]')).toBeNull();
    expect(view.querySelector("tbody app-table-actions button")).toBeNull();
  });
});
