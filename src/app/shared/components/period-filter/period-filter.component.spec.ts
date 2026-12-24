import { Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { By } from "@angular/platform-browser";
import { Calendar } from "primeng/calendar";
import { PrimeNGConfig } from "primeng/api";
import { PT_BR_TRANSLATION } from "../../../core/config/locale";
import { DateRange } from "../../utils/date-range.util";
import { PeriodFilterComponent } from "./period-filter.component";

@Component({
  standalone: true,
  imports: [PeriodFilterComponent],
  template: `
    <app-period-filter
      label="Data de abertura"
      inputId="opening"
      [from]="from"
      [to]="to"
      (periodChange)="emitted.push($event)"
    ></app-period-filter>
  `,
})
class HostComponent {
  from: string | null = null;
  to: string | null = null;
  emitted: DateRange[] = [];
}

describe("PeriodFilterComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let view: HTMLElement;

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const input = (id: string): HTMLInputElement => view.querySelector(`#${id}`) as HTMLInputElement;

  const type = async (id: string, text: string): Promise<void> => {
    const field = input(id);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
    field.value = text;
    field.dispatchEvent(new Event("input"));
    await settle();
  };

  const presetButton = (label: string): HTMLButtonElement =>
    Array.from(view.querySelectorAll<HTMLButtonElement>(".period-presets button")).find(
      (button) => button.textContent?.trim() === label,
    ) as HTMLButtonElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();
    TestBed.inject(PrimeNGConfig).setTranslation(PT_BR_TRANSLATION);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    view = fixture.nativeElement;
  });

  it("renders one labelled range calendar", async () => {
    await settle();
    expect(view.querySelector("label[for='opening']")?.textContent?.trim()).toBe("Data de abertura");
    expect(view.querySelectorAll("p-calendar").length).toBe(1);
    expect(input("opening")).not.toBeNull();
  });

  it("shows the period it receives as dd/MM/yyyy", async () => {
    host.from = "2026-12-01";
    host.to = "2026-12-20";
    await settle();
    expect(input("opening").value).toBe("01/12/2026 - 20/12/2026");
  });

  it("follows partial periods when they change from outside", async () => {
    host.from = "2026-12-01";
    await settle();
    expect(input("opening").value).toBe("01/12/2026");
    host.from = null;
    host.to = "2026-12-05";
    await settle();
    expect(input("opening").value.trim()).toBe("- 05/12/2026");
    expect(host.emitted).toEqual([]);
  });

  it("offers the four shortcuts", async () => {
    await settle();
    const labels = Array.from(view.querySelectorAll(".period-presets button")).map((button) =>
      button.textContent?.trim(),
    );
    expect(labels).toEqual(["Hoje", "Últimos 7 dias", "Este mês", "Mês passado"]);
    expect(view.querySelector(".period-presets")?.getAttribute("aria-label")).toBe(
      "Atalhos de período: Data de abertura",
    );
  });

  it("emits the range of a shortcut built from local date parts", async () => {
    await settle();
    presetButton("Hoje").click();
    await settle();
    const today = new Date();
    const expected = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
    expect(host.emitted).toEqual([{ from: expected, to: expected }]);
  });

  it("marks the shortcut that matches the current period", async () => {
    await settle();
    presetButton("Este mês").click();
    host.from = host.emitted[0].from;
    host.to = host.emitted[0].to;
    await settle();
    expect(presetButton("Este mês").getAttribute("aria-pressed")).toBe("true");
    expect(presetButton("Hoje").getAttribute("aria-pressed")).toBe("false");
  });

  it("emits when a valid date is typed", async () => {
    await settle();
    await type("opening", "05/12/2026");
    expect(host.emitted).toEqual([{ from: "2026-12-05", to: null }]);
    await type("opening", "05/12/2026 - 20/12/2026");
    expect(host.emitted[1]).toEqual({ from: "2026-12-05", to: "2026-12-20" });
  });

  it("emits the start on the first calendar selection and the complete range on the second", async () => {
    await settle();
    const calendar = fixture.debugElement.query(By.directive(Calendar)).componentInstance as Calendar;
    calendar.selectDate({ day: 5, month: 11, year: 2026 });
    await settle();
    expect(host.emitted).toEqual([{ from: "2026-12-05", to: null }]);
    calendar.selectDate({ day: 20, month: 11, year: 2026 });
    await settle();
    expect(host.emitted[1]).toEqual({ from: "2026-12-05", to: "2026-12-20" });
  });

  it("restores the current period after invalid text loses focus", async () => {
    host.from = "2026-12-05";
    await settle();
    await type("opening", "1");
    expect(host.emitted).toEqual([]);
    input("opening").dispatchEvent(new Event("blur"));
    await settle();
    expect(input("opening").value).toBe("05/12/2026");
  });

  it("accepts an end-only period typed in the range field", async () => {
    await settle();
    await type("opening", "- 20/12/2026");
    expect(host.emitted).toEqual([{ from: null, to: "2026-12-20" }]);
  });

  it("warns and does not emit when the start is after the end", async () => {
    host.from = "2026-12-10";
    host.to = "2026-12-20";
    await settle();
    await type("opening", "10/12/2026 - 01/12/2026");
    expect(host.emitted).toEqual([]);
    const alert = view.querySelector("[role='alert']") as HTMLElement;
    expect(alert.textContent).toContain("A data inicial não pode ser posterior à data final");
  });

  it("recovers from the warning when the dates become consistent", async () => {
    host.from = "2026-12-10";
    host.to = "2026-12-20";
    await settle();
    await type("opening", "10/12/2026 - 01/12/2026");
    await type("opening", "01/11/2026 - 01/12/2026");
    expect(host.emitted).toEqual([{ from: "2026-11-01", to: "2026-12-01" }]);
    expect(view.querySelector("[role='alert']")).toBeNull();
  });

  it("clears the whole period", async () => {
    host.from = "2026-12-01";
    host.to = "2026-12-20";
    await settle();
    const clear = view.querySelector(".p-calendar-clear-icon") as HTMLElement;
    expect(clear).not.toBeNull();
    clear.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle();
    expect(host.emitted).toEqual([{ from: null, to: null }]);
    expect(input("opening").value).toBe("");
  });
});
