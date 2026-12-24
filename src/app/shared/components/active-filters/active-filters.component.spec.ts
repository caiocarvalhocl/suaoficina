import { Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActiveFilterChip } from "../../filters/filter-chips";
import { ActiveFiltersComponent } from "./active-filters.component";

@Component({
  standalone: true,
  imports: [ActiveFiltersComponent],
  template: `
    <app-active-filters
      [chips]="chips"
      (remove)="removed.push($event)"
      (clearAll)="cleared = cleared + 1"
    ></app-active-filters>
  `,
})
class HostComponent {
  chips: ActiveFilterChip[] = [];
  removed: ActiveFilterChip[] = [];
  cleared = 0;
}

describe("ActiveFiltersComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let view: HTMLElement;

  const period: ActiveFilterChip = {
    id: "createdFrom-createdTo",
    label: "Abertura: 01/12/2026 – 20/12/2026",
    keys: ["createdFrom", "createdTo"],
  };
  const client: ActiveFilterChip = {
    id: "clientId",
    label: "Cliente: Carlos Almeida",
    keys: ["clientId"],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    view = fixture.nativeElement;
  });

  it("renders nothing without chips", () => {
    fixture.detectChanges();
    expect(view.querySelector(".active-filters")).toBeNull();
  });

  it("lists the chips with their human labels inside a labelled region", () => {
    host.chips = [period, client];
    fixture.detectChanges();
    const region = view.querySelector("section") as HTMLElement;
    expect(region.getAttribute("aria-label")).toBe("Filtros ativos");
    expect(Array.from(view.querySelectorAll(".chip-label")).map((label) => label.textContent?.trim())).toEqual([
      "Abertura: 01/12/2026 – 20/12/2026",
      "Cliente: Carlos Almeida",
    ]);
    expect(view.querySelectorAll("li").length).toBe(2);
  });

  it("gives each remove button an accessible name", () => {
    host.chips = [client];
    fixture.detectChanges();
    const button = view.querySelector(".chip-remove") as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).toBe("Remover filtro Cliente: Carlos Almeida");
    expect(button.type).toBe("button");
  });

  it("emits the chip that was removed", () => {
    host.chips = [period, client];
    fixture.detectChanges();
    (view.querySelectorAll(".chip-remove")[1] as HTMLButtonElement).click();
    expect(host.removed).toEqual([client]);
  });

  it("emits clearAll from the Limpar filtros button", () => {
    host.chips = [client];
    fixture.detectChanges();
    const clear = view.querySelector(".clear-all") as HTMLButtonElement;
    expect(clear.textContent?.trim()).toBe("Limpar filtros");
    clear.click();
    expect(host.cleared).toBe(1);
  });
});
