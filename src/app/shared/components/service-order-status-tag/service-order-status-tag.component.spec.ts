import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ServiceOrderStatusTagComponent } from "./service-order-status-tag.component";
import { ServiceOrderStatus } from "@core/services/service-order.service";

describe("ServiceOrderStatusTagComponent", () => {
  let fixture: ComponentFixture<ServiceOrderStatusTagComponent>;

  const render = (status: ServiceOrderStatus | undefined): HTMLElement => {
    fixture.componentRef.setInput("status", status);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ServiceOrderStatusTagComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(ServiceOrderStatusTagComponent);
  });

  const cases: [ServiceOrderStatus, string, string][] = [
    ["QUOTE", "Orçamento", "p-tag-secondary"],
    ["OPEN", "Aberta", "p-tag-info"],
    ["IN_PROGRESS", "Em Andamento", "p-tag-warning"],
    ["WAITING_PARTS", "Aguardando Peças", "p-tag-warning"],
    ["COMPLETED", "Concluída", "p-tag-success"],
    ["CANCELLED", "Cancelada", "p-tag-danger"],
    ["REJECTED", "Recusada", "p-tag-danger"],
  ];

  cases.forEach(([status, label, severityClass]) => {
    it(`renders ${status} as "${label}"`, () => {
      const tag = render(status).querySelector(".p-tag");

      expect(tag?.textContent?.trim()).toBe(label);
      expect(tag?.classList).toContain(severityClass);
    });
  });

  it("renders an empty tag when there is no status", () => {
    const tag = render(undefined).querySelector(".p-tag");

    expect(tag?.textContent?.trim()).toBe("");
  });

  it("falls back to the raw value for an unknown status", () => {
    const tag = render("ARCHIVED" as ServiceOrderStatus).querySelector(".p-tag");

    expect(tag?.textContent?.trim()).toBe("ARCHIVED");
    expect(tag?.classList).toContain("p-tag-info");
  });
});
