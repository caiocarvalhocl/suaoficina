import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { Component, signal } from "@angular/core";
import { ConfirmationService, MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { ServiceOrderCancellationComponent } from "./service-order-cancellation.component";
import {
  ServiceOrder,
  ServiceOrderCancellationRequest,
  ServiceOrderService,
} from "../../../core/services/service-order.service";
import { UserRole } from "../../../core/services/auth.service";
import { provideSignedInAs } from "../../../core/auth/permission.testing";

const baseOrder: ServiceOrder = {
  id: 1,
  clientId: 5,
  vehicleId: 10,
  status: "IN_PROGRESS",
  responsibleId: 3,
  responsibleName: "Marcos",
  items: [],
};

const pendingOrder: ServiceOrder = {
  ...baseOrder,
  cancellationRequestPending: true,
  cancellationRequestReason: "Cliente desistiu",
  cancellationRequestedByUserName: "Marcos",
  cancellationRequestedAt: "2026-03-10T09:30:00",
};

const historyEntry = (
  overrides: Partial<ServiceOrderCancellationRequest> = {},
): ServiceOrderCancellationRequest => ({
  id: 1,
  serviceOrderId: 1,
  reason: "Cliente desistiu",
  status: "PENDING",
  requestedByUserId: 3,
  requestedByUserName: "Marcos",
  requestedAt: "2026-03-10T09:30:00",
  decidedByUserId: null,
  decidedByUserName: null,
  decidedAt: null,
  decisionReason: null,
  ...overrides,
});

@Component({
  standalone: true,
  imports: [ServiceOrderCancellationComponent],
  template: `<app-service-order-cancellation
    [order]="order()"
    [view]="view"
    (orderChange)="changed.push($event)"
  />`,
})
class HostComponent {
  order = signal<ServiceOrder>(baseOrder);
  view: "actions" | "history" = "actions";
  changed: ServiceOrder[] = [];
}

describe("ServiceOrderCancellationComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let service: jasmine.SpyObj<ServiceOrderService>;
  let messages: MessageService;
  let confirmations: ConfirmationService;

  const configure = async (role: UserRole, userId: number, view: "actions" | "history" = "actions") => {
    service = jasmine.createSpyObj("ServiceOrderService", [
      "findCancellationRequests",
      "requestCancellation",
      "approveCancellation",
      "denyCancellation",
    ]);
    service.findCancellationRequests.and.returnValue(of([]));
    messages = new MessageService();
    spyOn(messages, "add").and.callThrough();
    confirmations = new ConfirmationService();

    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideNoopAnimations(),
        provideSignedInAs(role, userId),
        { provide: ServiceOrderService, useValue: service },
        { provide: MessageService, useValue: messages },
        { provide: ConfirmationService, useValue: confirmations },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.view = view;
  };

  const render = async (order: ServiceOrder = baseOrder): Promise<HTMLElement> => {
    fixture.componentInstance.order.set(order);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const child = (): ServiceOrderCancellationComponent =>
    fixture.debugElement.children[0].componentInstance;

  const labels = (root: HTMLElement): string[] =>
    Array.from(root.querySelectorAll("button")).map((b) => (b.textContent ?? "").trim());

  const click = (root: HTMLElement, label: string): void => {
    const button = Array.from(root.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === label,
    );
    expect(button).withContext(`button ${label}`).toBeDefined();
    button!.click();
    fixture.detectChanges();
  };

  describe("as the responsible mechanic", () => {
    beforeEach(async () => configure("MECANICO", 3));

    for (const status of ["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS"] as const) {
      it(`offers the request while the order is ${status}`, async () => {
        const root = await render({ ...baseOrder, status });

        expect(labels(root)).toContain("Solicitar cancelamento");
      });
    }

    for (const status of ["COMPLETED", "CANCELLED", "REJECTED"] as const) {
      it(`does not offer the request once the order is ${status}`, async () => {
        const root = await render({ ...baseOrder, status });

        expect(labels(root)).not.toContain("Solicitar cancelamento");
      });
    }

    it("does not offer a second request while one is pending", async () => {
      const root = await render(pendingOrder);

      expect(labels(root)).not.toContain("Solicitar cancelamento");
      expect(root.textContent).toContain("Cancelamento solicitado por");
      expect(root.textContent).toContain("Marcos");
      expect(root.textContent).toContain("10/03/2026 09:30");
      expect(root.querySelector("#cancellationReason")?.textContent).toBe("Cliente desistiu");
    });

    it("hides the decision buttons", async () => {
      const root = await render(pendingOrder);

      expect(labels(root)).not.toContain("Aprovar cancelamento");
      expect(labels(root)).not.toContain("Negar cancelamento");
    });

    it("keeps the send button disabled until a reason is typed", async () => {
      const root = await render();

      click(root, "Solicitar cancelamento");
      expect(child().showRequestDialog).toBeTrue();
      expect(child().hasRequestReason).toBeFalse();

      child().requestReason = "   ";
      expect(child().hasRequestReason).toBeFalse();

      child().submitRequest();
      expect(service.requestCancellation).not.toHaveBeenCalled();

      child().requestReason = "Cliente desistiu";
      expect(child().hasRequestReason).toBeTrue();
    });

    it("submits the trimmed reason and emits the updated order", async () => {
      const updated: ServiceOrder = { ...pendingOrder };
      service.requestCancellation.and.returnValue(of(updated));
      const root = await render();

      child().openRequestDialog();
      child().requestReason = "  Cliente desistiu  ";
      child().submitRequest();
      fixture.detectChanges();

      expect(service.requestCancellation).toHaveBeenCalledWith(1, "Cliente desistiu");
      expect(fixture.componentInstance.changed).toEqual([updated]);
      expect(child().showRequestDialog).toBeFalse();
      expect(child().submitting()).toBeFalse();
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success" }),
      );
      expect(root).toBeTruthy();
    });

    it("clears the reason every time the request dialog opens", async () => {
      await render();
      child().requestReason = "antigo";

      child().openRequestDialog();

      expect(child().requestReason).toBe("");
    });

    it("shows the API message when the request is refused", async () => {
      service.requestCancellation.and.returnValue(
        throwError(() => ({
          error: { message: "Já existe uma solicitação de cancelamento pendente para esta OS" },
        })),
      );
      await render();

      child().openRequestDialog();
      child().requestReason = "Cliente desistiu";
      child().submitRequest();

      expect(fixture.componentInstance.changed).toEqual([]);
      expect(child().showRequestDialog).toBeTrue();
      expect(child().submitting()).toBeFalse();
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "error",
          detail: "Já existe uma solicitação de cancelamento pendente para esta OS",
        }),
      );
    });

    it("prefers the field errors of the API", async () => {
      service.requestCancellation.and.returnValue(
        throwError(() => ({
          error: {
            message: "Dados inválidos",
            errors: { reason: "Motivo do cancelamento é obrigatório" },
          },
        })),
      );
      await render();

      child().requestReason = "x";
      child().submitRequest();

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Motivo do cancelamento é obrigatório" }),
      );
    });

    it("falls back to a generic message", async () => {
      service.requestCancellation.and.returnValue(throwError(() => new Error("boom")));
      await render();

      child().requestReason = "x";
      child().submitRequest();

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível solicitar o cancelamento" }),
      );
    });

    it("does not load the history in the actions view", async () => {
      await render();

      expect(service.findCancellationRequests).not.toHaveBeenCalled();
    });
  });

  describe("as another mechanic", () => {
    beforeEach(async () => configure("MECANICO", 4));

    it("cannot request the cancellation", async () => {
      const root = await render();

      expect(labels(root)).not.toContain("Solicitar cancelamento");
    });

    it("cannot request it for an order without responsible", async () => {
      const root = await render({ ...baseOrder, responsibleId: null });

      expect(labels(root)).not.toContain("Solicitar cancelamento");
    });
  });

  describe("as an operator", () => {
    beforeEach(async () => configure("OPERADOR", 2));

    it("does not offer to request a cancellation", async () => {
      const root = await render();

      expect(labels(root)).not.toContain("Solicitar cancelamento");
    });

    it("shows nothing when there is no pending request", async () => {
      const root = await render();

      expect(root.querySelector(".order-notice")).toBeNull();
    });

    it("offers to approve or deny a pending request", async () => {
      const root = await render(pendingOrder);

      expect(labels(root)).toContain("Aprovar cancelamento");
      expect(labels(root)).toContain("Negar cancelamento");
    });

    it("asks for confirmation before approving", async () => {
      const confirm = spyOn(confirmations, "confirm");
      const root = await render(pendingOrder);

      click(root, "Aprovar cancelamento");

      expect(confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ header: "Aprovar Cancelamento" }),
      );
      expect(service.approveCancellation).not.toHaveBeenCalled();
    });

    it("approves once confirmed and emits the cancelled order", async () => {
      const cancelled: ServiceOrder = { ...baseOrder, status: "CANCELLED" };
      service.approveCancellation.and.returnValue(of(cancelled));
      spyOn(confirmations, "confirm").and.callFake((confirmation) => {
        confirmation.accept?.();
        return confirmations;
      });
      const root = await render(pendingOrder);

      click(root, "Aprovar cancelamento");

      expect(service.approveCancellation).toHaveBeenCalledWith(1);
      expect(fixture.componentInstance.changed).toEqual([cancelled]);
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success" }),
      );
    });

    it("reports a failed approval", async () => {
      service.approveCancellation.and.returnValue(
        throwError(() => ({ error: { message: "Não há solicitação de cancelamento pendente para esta OS" } })),
      );
      await render(pendingOrder);

      child().approve();

      expect(fixture.componentInstance.changed).toEqual([]);
      expect(child().submitting()).toBeFalse();
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "error",
          detail: "Não há solicitação de cancelamento pendente para esta OS",
        }),
      );
    });

    it("falls back to a generic message when the approval fails", async () => {
      service.approveCancellation.and.returnValue(throwError(() => new Error("boom")));
      await render(pendingOrder);

      child().approve();

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível aprovar o cancelamento" }),
      );
    });

    it("opens the denial dialog with an empty reason", async () => {
      const root = await render(pendingOrder);
      child().denyReason = "antigo";

      click(root, "Negar cancelamento");

      expect(child().showDenyDialog).toBeTrue();
      expect(child().denyReason).toBe("");
    });

    it("denies with the trimmed reason", async () => {
      const denied: ServiceOrder = { ...baseOrder };
      service.denyCancellation.and.returnValue(of(denied));
      await render(pendingOrder);

      child().openDenyDialog();
      child().denyReason = "  Peça já instalada ";
      child().deny();

      expect(service.denyCancellation).toHaveBeenCalledWith(1, "Peça já instalada");
      expect(fixture.componentInstance.changed).toEqual([denied]);
      expect(child().showDenyDialog).toBeFalse();
    });

    it("denies without a reason", async () => {
      service.denyCancellation.and.returnValue(of(baseOrder));
      await render(pendingOrder);

      child().denyReason = "   ";
      child().deny();

      expect(service.denyCancellation).toHaveBeenCalledWith(1, undefined);
    });

    it("reports a failed denial and keeps the dialog open", async () => {
      service.denyCancellation.and.returnValue(
        throwError(() => ({
          error: { message: "Dados inválidos", errors: { reason: "Motivo da negativa deve ter no máximo 255 caracteres" } },
        })),
      );
      await render(pendingOrder);

      child().openDenyDialog();
      child().deny();

      expect(child().showDenyDialog).toBeTrue();
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Motivo da negativa deve ter no máximo 255 caracteres" }),
      );
    });

    it("falls back to a generic message when the denial fails", async () => {
      service.denyCancellation.and.returnValue(throwError(() => new Error("boom")));
      await render(pendingOrder);

      child().deny();

      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível negar o cancelamento" }),
      );
    });
  });

  describe("history view", () => {
    beforeEach(async () => configure("ADMIN", 1, "history"));

    it("shows nothing when the order has no requests", async () => {
      const root = await render();

      expect(service.findCancellationRequests).toHaveBeenCalledWith(1);
      expect(root.querySelector("p-table")).toBeNull();
      expect(labels(root)).toEqual([]);
    });

    it("lists the requests with their situation and decision", async () => {
      service.findCancellationRequests.and.returnValue(
        of([
          historyEntry({ id: 1, status: "PENDING" }),
          historyEntry({
            id: 2,
            status: "DENIED",
            decidedByUserId: 1,
            decidedByUserName: "Administrador",
            decidedAt: "2026-03-10T10:00:00",
            decisionReason: "Peça instalada",
          }),
          historyEntry({
            id: 3,
            status: "APPROVED",
            decidedByUserId: 1,
            decidedByUserName: "Administrador",
            decidedAt: "2026-03-11T10:00:00",
          }),
          historyEntry({
            id: 4,
            status: "DENIED",
            decidedAt: "2026-03-12T10:00:00",
            decisionReason: "Encerrada automaticamente: a OS foi concluída",
          }),
        ]),
      );

      const root = await render();
      const rows = Array.from(root.querySelectorAll("tbody tr"));

      expect(rows.length).toBe(4);
      expect(rows[0].textContent).toContain("Pendente");
      expect(rows[1].textContent).toContain("Negada");
      expect(rows[1].textContent).toContain("Administrador");
      expect(rows[1].textContent).toContain("Peça instalada");
      expect(rows[2].textContent).toContain("Aprovada");
      expect(rows[3].textContent).toContain("Encerrada automaticamente: a OS foi concluída");
      expect(rows[0].querySelectorAll("td")[4].textContent?.trim()).toBe("—");
    });

    it("clears the history when it cannot be loaded", async () => {
      service.findCancellationRequests.and.returnValue(throwError(() => new Error("boom")));

      const root = await render();

      expect(child().history()).toEqual([]);
      expect(root.querySelector("p-table")).toBeNull();
    });

    it("reloads the history when the request state changes", async () => {
      await render();
      service.findCancellationRequests.calls.reset();

      fixture.componentInstance.order.set(pendingOrder);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(service.findCancellationRequests).toHaveBeenCalledTimes(1);

      fixture.componentInstance.order.set({ ...pendingOrder, notes: "outra" });
      fixture.detectChanges();
      await fixture.whenStable();

      expect(service.findCancellationRequests).toHaveBeenCalledTimes(1);
    });

    it("skips the history of an order that is not saved yet", async () => {
      await render({ ...baseOrder, id: undefined });

      expect(service.findCancellationRequests).not.toHaveBeenCalled();
      expect(child().history()).toEqual([]);
    });

    it("labels the request situations", async () => {
      await render();

      expect(child().statusLabel("PENDING")).toBe("Pendente");
      expect(child().statusSeverity("PENDING")).toBe("warning");
      expect(child().statusLabel("APPROVED")).toBe("Aprovada");
      expect(child().statusSeverity("APPROVED")).toBe("success");
      expect(child().statusLabel("DENIED")).toBe("Negada");
      expect(child().statusSeverity("DENIED")).toBe("danger");
    });
  });
});
