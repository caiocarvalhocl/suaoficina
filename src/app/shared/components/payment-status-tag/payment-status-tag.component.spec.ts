import { ComponentFixture, TestBed } from "@angular/core/testing";
import { PaymentStatusTagComponent } from "./payment-status-tag.component";
import type { PaymentStatus } from "@core/services/payment.service";

describe("PaymentStatusTagComponent", () => {
  let fixture: ComponentFixture<PaymentStatusTagComponent>;

  const render = (status: PaymentStatus | null | undefined): HTMLElement => {
    fixture.componentRef.setInput("status", status);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PaymentStatusTagComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(PaymentStatusTagComponent);
  });

  const cases: [PaymentStatus, string, string][] = [
    ["UNPAID", "Não paga", "p-tag-danger"],
    ["PARTIAL", "Parcial", "p-tag-warning"],
    ["PAID", "Paga", "p-tag-success"],
  ];

  cases.forEach(([status, label, severityClass]) => {
    it(`renders ${status} as "${label}"`, () => {
      const tag = render(status).querySelector(".p-tag");

      expect(tag?.textContent?.trim()).toBe(label);
      expect(tag?.classList).toContain(severityClass);
    });
  });

  it("renders an empty tag when there is no status", () => {
    expect(render(null).querySelector(".p-tag")?.textContent?.trim()).toBe("");
  });

  it("falls back to the raw value for an unknown status", () => {
    const tag = render("REFUNDED" as PaymentStatus).querySelector(".p-tag");

    expect(tag?.textContent?.trim()).toBe("REFUNDED");
    expect(tag?.classList).toContain("p-tag-info");
  });
});
