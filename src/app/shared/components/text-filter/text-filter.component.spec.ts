import { Component } from "@angular/core";
import { ComponentFixture, TestBed, fakeAsync, tick } from "@angular/core/testing";
import { TextFilterComponent } from "./text-filter.component";

@Component({
  standalone: true,
  imports: [TextFilterComponent],
  template: `
    <app-text-filter
      label="Marca"
      inputId="brand"
      placeholder="Ex.: Honda"
      [maxLength]="maxLength"
      [value]="value"
      (valueChange)="changes.push($event)"
    ></app-text-filter>
  `,
})
class HostComponent {
  value: string | null = null;
  maxLength: number | null = null;
  changes: (string | null)[] = [];
}

describe("TextFilterComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let view: HTMLElement;

  const field = (): HTMLInputElement => view.querySelector("#brand") as HTMLInputElement;

  const type = (text: string): void => {
    field().value = text;
    field().dispatchEvent(new Event("input"));
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    view = fixture.nativeElement;
    fixture.detectChanges();
  });

  it("labels the input", () => {
    expect(view.querySelector("label[for='brand']")?.textContent?.trim()).toBe("Marca");
    expect(field().placeholder).toBe("Ex.: Honda");
  });

  it("limits the length of the text when asked to", () => {
    expect(field().hasAttribute("maxlength")).toBeFalse();
    host.maxLength = 4;
    fixture.detectChanges();
    expect(field().getAttribute("maxlength")).toBe("4");
  });

  it("shows the value that comes from outside", async () => {
    host.value = "Honda";
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field().value).toBe("Honda");
  });

  it("emits the trimmed text after the user stops typing", fakeAsync(() => {
    type("  hon ");
    tick(499);
    expect(host.changes).toEqual([]);
    tick(1);
    expect(host.changes).toEqual(["hon"]);
  }));

  it("emits only the last text typed within the debounce", fakeAsync(() => {
    type("h");
    tick(200);
    type("ho");
    tick(500);
    expect(host.changes).toEqual(["ho"]);
  }));

  it("emits null when the text is erased", fakeAsync(() => {
    host.value = "honda";
    fixture.detectChanges();
    tick();
    type("   ");
    tick(500);
    expect(host.changes).toEqual([null]);
  }));

  it("does not emit again for the same text", fakeAsync(() => {
    type("honda");
    tick(500);
    type("honda ");
    tick(500);
    expect(host.changes).toEqual(["honda"]);
  }));

  it("does not echo back the value it just emitted", fakeAsync(() => {
    type("honda");
    tick(500);
    type("hondas");
    host.value = "honda";
    fixture.detectChanges();
    tick();
    expect(field().value).toBe("hondas");
    tick(500);
    expect(host.changes).toEqual(["honda", "hondas"]);
  }));

  it("empties the field when the value is cleared from outside", fakeAsync(() => {
    type("honda");
    tick(500);
    host.value = "honda";
    fixture.detectChanges();
    host.value = null;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    tick();
    expect(field().value).toBe("");
    expect(host.changes).toEqual(["honda"]);
  }));

  it("stops listening when destroyed", fakeAsync(() => {
    type("honda");
    fixture.destroy();
    tick(500);
    expect(host.changes).toEqual([]);
  }));
});
