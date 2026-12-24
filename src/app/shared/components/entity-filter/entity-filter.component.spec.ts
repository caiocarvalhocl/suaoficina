import { Component } from "@angular/core";
import { ComponentFixture, TestBed, fakeAsync, tick } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { Observable, of } from "rxjs";
import { EntityOption } from "../../filters/entity-selection";
import { EntityFilterComponent } from "./entity-filter.component";

@Component({
  standalone: true,
  imports: [EntityFilterComponent],
  template: `
    <app-entity-filter
      label="Cliente"
      inputId="client"
      placeholder="Buscar cliente..."
      [search]="search"
      [selected]="selected"
      [disabled]="disabled"
      (selectedChange)="changes.push($event)"
    ></app-entity-filter>
  `,
})
class HostComponent {
  selected: EntityOption | null = null;
  disabled = false;
  changes: (EntityOption | null)[] = [];
  terms: string[] = [];
  search = (term: string): Observable<EntityOption[]> => {
    this.terms.push(term);
    return of([
      { id: 1, label: "Carlos Almeida" },
      { id: 2, label: "Carla Dias" },
    ]);
  };
}

describe("EntityFilterComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let view: HTMLElement;
  let child: EntityFilterComponent;

  const field = (): HTMLInputElement => view.querySelector("#client") as HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    view = fixture.nativeElement;
    fixture.detectChanges();
    child = fixture.debugElement.children[0].componentInstance;
  });

  it("labels the input", () => {
    expect(view.querySelector("label[for='client']")?.textContent?.trim()).toBe("Cliente");
    expect(field().placeholder).toBe("Buscar cliente...");
  });

  it("shows the label of the selected option", async () => {
    host.selected = { id: 1, label: "Carlos Almeida" };
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field().value).toBe("Carlos Almeida");
  });

  it("searches after the debounce and exposes the suggestions", fakeAsync(() => {
    child.onComplete({ query: "car" });
    tick(299);
    expect(host.terms).toEqual([]);
    tick(1);
    expect(host.terms).toEqual(["car"]);
    expect(child.lookup.suggestions().map((option) => option.label)).toEqual([
      "Carlos Almeida",
      "Carla Dias",
    ]);
  }));

  it("emits the option the user picks", () => {
    child.onValueChange({ id: 2, label: "Carla Dias" });
    expect(host.changes).toEqual([{ id: 2, label: "Carla Dias" }]);
  });

  it("emits null when the selection is cleared", () => {
    host.selected = { id: 2, label: "Carla Dias" };
    fixture.detectChanges();
    child.onValueChange(null);
    expect(host.changes).toEqual([null]);
  });

  it("does not emit while the user is only typing", () => {
    child.onValueChange("ca");
    expect(host.changes).toEqual([]);
  });

  it("does not emit when the picked option is already selected", () => {
    host.selected = { id: 2, label: "Carla Dias" };
    fixture.detectChanges();
    child.onValueChange({ id: 2, label: "Carla Dias" });
    expect(host.changes).toEqual([]);
  });

  it("can be disabled", () => {
    host.disabled = true;
    fixture.detectChanges();
    expect(field().disabled).toBeTrue();
  });
});
