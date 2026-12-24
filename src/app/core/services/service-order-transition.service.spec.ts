import { TestBed } from "@angular/core/testing";
import { of } from "rxjs";
import { provideSignedInAs } from "../auth/permission.testing";
import { UserRole } from "./auth.service";
import { ServiceOrder, ServiceOrderService, ServiceOrderStatus } from "./service-order.service";
import { ServiceOrderTransitionService } from "./service-order-transition.service";

describe("ServiceOrderTransitionService", () => {
  const order: ServiceOrder = { id: 1, clientId: 1, vehicleId: 1, responsibleId: 1 };
  const statuses: ServiceOrderStatus[] = ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS", "COMPLETED", "CANCELLED", "REJECTED"];
  let api: jasmine.SpyObj<ServiceOrderService>;

  function setup(role: UserRole, id = 1): ServiceOrderTransitionService {
    api = jasmine.createSpyObj("ServiceOrderService", ["approve", "changeStatus"]);
    api.approve.and.returnValue(of({ ...order, status: "OPEN" }));
    api.changeStatus.and.returnValue(of({ ...order, status: "IN_PROGRESS" }));
    TestBed.configureTestingModule({
      providers: [provideSignedInAs(role, id), { provide: ServiceOrderService, useValue: api }],
    });
    return TestBed.inject(ServiceOrderTransitionService);
  }

  for (const role of ["ADMIN", "OPERADOR"] as const) {
    it(`allows the API transitions for ${role} except cancellation and rejection`, () => {
      const service = setup(role, 2);
      const expected: Record<ServiceOrderStatus, ServiceOrderStatus[]> = {
        QUOTE: ["OPEN"], OPEN: ["IN_PROGRESS"], IN_PROGRESS: ["WAITING_PARTS", "COMPLETED"],
        WAITING_PARTS: ["IN_PROGRESS"], COMPLETED: [], CANCELLED: [], REJECTED: [],
      };
      for (const status of statuses) {
        expect(statuses.filter((target) => service.canMove({ ...order, status }, target))).toEqual(expected[status]);
      }
    });
  }

  it("blocks completion while an addendum is pending", () => {
    const service = setup("ADMIN");
    const pending: ServiceOrder = { ...order, status: "IN_PROGRESS", hasPendingAddendum: true };
    expect(service.canMove(pending, "COMPLETED")).toBeFalse();
    expect(service.canMove(pending, "WAITING_PARTS")).toBeTrue();
    service.move(pending, "COMPLETED").subscribe({
      error: err => expect(err.error.message).toContain("aditivo"),
    });
    expect(api.changeStatus).not.toHaveBeenCalled();
  });

  it("uses the dedicated approval endpoint", () => {
    const service = setup("ADMIN");
    service.move({ ...order, status: "QUOTE" }, "OPEN").subscribe();
    expect(api.approve).toHaveBeenCalledWith(1);
    expect(api.changeStatus).not.toHaveBeenCalled();
  });

  it("allows the responsible mechanic to move active orders but not approve quotes", () => {
    const service = setup("MECANICO");
    expect(service.canMove({ ...order, status: "OPEN" }, "IN_PROGRESS")).toBeTrue();
    expect(service.canMove({ ...order, status: "IN_PROGRESS" }, "COMPLETED")).toBeTrue();
    expect(service.canMove({ ...order, status: "QUOTE" }, "OPEN")).toBeFalse();
    expect(service.canMove({ ...order, status: "OPEN", responsibleId: 2 }, "IN_PROGRESS")).toBeFalse();
    expect(service.canMove({ ...order, status: "OPEN", responsibleId: null }, "IN_PROGRESS")).toBeFalse();
  });

  it("rejects invalid transitions locally", () => {
    const service = setup("ADMIN");
    service.move({ ...order, status: "OPEN" }, "COMPLETED").subscribe({
      error: (err) => expect(err.error.message).toBe("Transição inválida: OPEN → COMPLETED"),
    });
    expect(api.changeStatus).not.toHaveBeenCalled();
  });
});
