import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { of, Subject, throwError } from "rxjs";
import { AgendaOrder, AgendaResponse, AgendaService } from "@core/services/agenda.service";
import { AgendaComponent } from "./agenda.component";

describe("AgendaComponent", () => {
  let fixture: ComponentFixture<AgendaComponent>;
  let service: jasmine.SpyObj<AgendaService>;
  const order: AgendaOrder = {
    id: 1, status: "OPEN", expectedDeliveryAt: "2026-12-23T14:30:00",
    clientName: "Maria", vehiclePlate: "ABC1D23", vehicleModel: "Honda CG",
    responsibleId: 2, responsibleName: "João", reportedProblem: "Freio",
  };
  const response: AgendaResponse = {
    from: "2026-12-21", to: "2026-12-27",
    days: [{ date: "2026-12-23", orders: [order] }, { date: "2026-12-24", orders: [] }],
    overdue: [order], overdueTotal: 52, unscheduledCount: 3,
  };

  beforeEach(() => {
    service = jasmine.createSpyObj("AgendaService", ["find"]);
    service.find.and.returnValue(of(response));
    TestBed.configureTestingModule({
      imports: [AgendaComponent],
      providers: [provideRouter([]), { provide: AgendaService, useValue: service }],
    });
    fixture = TestBed.createComponent(AgendaComponent);
    fixture.componentInstance.selectDate("2026-12-23");
  });

  it("loads Monday through Sunday in one request and renders cards and warnings", () => {
    fixture.detectChanges();
    expect(service.find).toHaveBeenCalledOnceWith("2026-12-21", "2026-12-27");
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain("Atrasadas (52)");
    expect(root.textContent).toContain("3 OS em andamento sem previsão de entrega");
    expect(root.textContent).toContain("Sem entregas previstas");
    expect(root.querySelector(".order-card")?.getAttribute("href")).toBe("/service-orders/1");
    expect(root.querySelector(".unscheduled a")?.getAttribute("href")).toBe("/service-orders?view=active");
    expect(root.textContent).not.toContain("R$");
  });

  it("switches periods, cancels stale requests and selects a single day", () => {
    const pending = new Subject<AgendaResponse>();
    service.find.and.returnValue(pending);
    fixture.detectChanges();
    fixture.componentInstance.move(1);
    expect(service.find).toHaveBeenCalledWith("2026-12-28", "2027-01-03");
    expect(pending.observed).toBeTrue();
    const next = new Subject<AgendaResponse>();
    service.find.and.returnValue(next);
    fixture.componentInstance.setView("day");
    expect(service.find).toHaveBeenCalledWith("2026-12-30", "2026-12-30");
    expect(pending.observed).toBeFalse();
    fixture.destroy();
    expect(next.observed).toBeFalse();
  });

  it("retries failed requests and renders an empty period", () => {
    service.find.and.returnValue(throwError(() => new Error("Falha")));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain("Tentar novamente");
    service.find.and.returnValue(of({ ...response, days: [], overdue: [], overdueTotal: 0, unscheduledCount: 0 }));
    fixture.componentInstance.reload();
    fixture.detectChanges();
    expect(root.textContent).toContain("Nenhuma entrega prevista neste período.");
    expect(root.querySelector(".overdue")).toBeNull();
  });
});
