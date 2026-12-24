import { Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TableFilterComponent } from "../table-filter/table-filter.component";

@Component({
  standalone: true,
  imports: [TableFilterComponent],
  template: `
    <app-table-filter [advancedCount]="count" (clearAll)="cleared = cleared + 1">
      <ng-template #dateFilters><p class="content">Conteúdo</p></ng-template>
      @if (entities) {
        <ng-template #entityFilters><p>Cliente</p></ng-template>
      }
    </app-table-filter>
  `,
})
class HostComponent {
  count = 0;
  cleared = 0;
  entities = false;
}

describe("FilterPanelComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let view: HTMLElement;

  const toggle = (): HTMLButtonElement => view.querySelector(".filter-button") as HTMLButtonElement;
  const body = (): HTMLElement => view.querySelector(".panel-body") as HTMLElement;

  const create = (count: number): void => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.count = count;
    view = fixture.nativeElement;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
  });

  it("starts collapsed without active filters", () => {
    create(0);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(body().hidden).toBeTrue();
    expect(view.querySelectorAll(".filter-button").length).toBe(1);
    expect(view.querySelector("p-overlaypanel")).toBeNull();
    expect(toggle().getAttribute("aria-label")).toBe("Filtros");
    expect(toggle().classList.contains("has-filters")).toBeFalse();
  });

  it("starts expanded when filters are already active", () => {
    create(2);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(body().hidden).toBeFalse();
    expect(toggle().getAttribute("aria-label")).toBe("Filtros (2 ativos)");
    expect(toggle().querySelector(".filter-count")?.textContent?.trim()).toBe("2");
    expect(toggle().classList.contains("has-filters")).toBeTrue();
  });

  it("toggles the projected content and keeps the aria relationship", () => {
    create(0);
    expect(toggle().getAttribute("aria-controls")).toBe(body().id);
    toggle().click();
    fixture.detectChanges();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(body().hidden).toBeFalse();
    expect(body().querySelector(".content")?.textContent).toBe("Conteúdo");
    toggle().click();
    fixture.detectChanges();
    expect(body().hidden).toBeTrue();
  });

  it("renders only the rows that contain filters", () => {
    create(0);
    expect(body().querySelector(".situation-row")).not.toBeNull();
    expect(body().querySelector(".date-row")).not.toBeNull();
    expect(body().querySelector(".entity-row")).toBeNull();
    fixture.componentInstance.entities = true;
    fixture.detectChanges();
    expect(body().querySelector(".entity-row")).not.toBeNull();
  });

  it("shows the active count and delegates clearing", () => {
    create(2);
    const footer = body().querySelector(".filters-footer") as HTMLElement;
    expect(footer.textContent).toContain("2 filtros ativos");
    const clear = footer.querySelector("button") as HTMLButtonElement;
    expect(clear.disabled).toBeFalse();
    clear.click();
    expect(fixture.componentInstance.cleared).toBe(1);
    fixture.componentInstance.count = 1;
    fixture.detectChanges();
    expect(footer.textContent).toContain("1 filtro ativo");
    fixture.componentInstance.count = 0;
    fixture.detectChanges();
    expect(footer.textContent).toContain("0 filtros ativos");
    expect(clear.disabled).toBeTrue();
  });

  it("closes the panel through the footer", () => {
    create(2);
    const close = body().querySelector(".footer-actions button:last-child") as HTMLButtonElement;
    close.click();
    fixture.detectChanges();
    expect(body().hidden).toBeTrue();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });
});
