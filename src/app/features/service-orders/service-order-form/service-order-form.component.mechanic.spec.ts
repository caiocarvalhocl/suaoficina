import { ServiceCatalogService } from "@core/services/service-catalog.service";
import { of as lookupOf } from "rxjs";
import { WorkshopService } from "@core/services/workshop.service";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, provideRouter } from "@angular/router";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { WritableSignal, signal } from "@angular/core";
import { ConfirmationService, MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { ServiceOrderFormComponent } from "./service-order-form.component";
import { ServiceOrderService } from "../../../core/services/service-order.service";
import { ClientService } from "../../../core/services/client.service";
import { VehicleService } from "../../../core/services/vehicle.service";
import { ProductService } from "../../../core/services/product.service";
import { PrintService } from "../../../core/services/print.service";
import { AuthService, User, UserRole } from "../../../core/services/auth.service";
import { UserService } from "../../../core/services/user.service";
import { demoUser } from "../../../core/auth/permission.testing";

describe("ServiceOrderFormComponent responsible mechanic", () => {
  let fixture: ComponentFixture<ServiceOrderFormComponent>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let userService: jasmine.SpyObj<UserService>;
  let currentUser: WritableSignal<User | null>;
  let messages: MessageService;

  const configure = async (role: UserRole, userId: number, orderId: string | null) => {
    currentUser = signal<User | null>(demoUser(role, userId));
    messages = new MessageService();
    spyOn(messages, "add").and.callThrough();
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", [
      "findById",
      "findDecisions", "getQuoteLink", "createQuoteLink",
      "findCancellationRequests",
      "requestCancellation",
      "approveCancellation",
      "denyCancellation",
      "create",
      "update",
    ]);
    serviceOrderService.getQuoteLink.and.returnValue(throwError(() => ({ status: 404 })));
    serviceOrderService.findDecisions.and.returnValue(of([]));
    serviceOrderService.findCancellationRequests.and.returnValue(of([]));
    userService = jasmine.createSpyObj("UserService", ["findMechanics"]);
    userService.findMechanics.and.returnValue(
      of([
        { id: 3, name: "Marcos" },
        { id: 4, name: "Nilton" },
      ]),
    );
    const clientService = jasmine.createSpyObj("ClientService", ["search", "findById"]);
    clientService.findById.and.returnValue(of({ id: 5, name: "Maria" }));
    const vehicleService = jasmine.createSpyObj("VehicleService", ["findByClient", "findById"]);
    vehicleService.findByClient.and.returnValue(
      of([{ id: 10, clientId: 5, licensePlate: "ABC1234", brand: "Honda", model: "CG 160" }]),
    );

    await TestBed.configureTestingModule({
      imports: [ServiceOrderFormComponent],
      providers: [
        { provide: ServiceCatalogService, useValue: { findAllActive: () => lookupOf([]) } },
        { provide: WorkshopService, useValue: { get: () => of({ name: null }) } },
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: ClientService, useValue: clientService },
        { provide: VehicleService, useValue: vehicleService },
        { provide: ProductService, useValue: jasmine.createSpyObj("ProductService", ["search"]) },
        { provide: PrintService, useValue: jasmine.createSpyObj("PrintService", ["print"]) },
        { provide: UserService, useValue: userService },
        { provide: AuthService, useValue: { currentUser } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => orderId } } },
        },
      ],
    })
      .overrideComponent(ServiceOrderFormComponent, {
        set: { providers: [{ provide: MessageService, useValue: messages }, ConfirmationService] },
      })
      .compileComponents();
  };

  const render = async (order: Record<string, unknown> | null): Promise<HTMLElement> => {
    if (order) {
      serviceOrderService.findById.and.returnValue(
        of({ id: 1, clientId: 5, vehicleId: 10, status: "IN_PROGRESS", items: [], ...order } as any),
      );
    }
    fixture = TestBed.createComponent(ServiceOrderFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const labels = (root: HTMLElement): string[] =>
    Array.from(root.querySelectorAll("button")).map((b) => (b.textContent ?? "").trim());

  describe("as an operator", () => {
    beforeEach(async () => configure("OPERADOR", 2, "1"));

    it("loads the mechanics and offers them as the responsible", async () => {
      const root = await render({ responsibleId: 3, responsibleName: "Marcos" });

      expect(userService.findMechanics).toHaveBeenCalled();
      expect(root.querySelector("#responsible")).not.toBeNull();
      expect(root.querySelector("#responsibleName")).toBeNull();
      expect(fixture.componentInstance.responsibleOptions().map((m) => m.name)).toEqual([
        "Marcos",
        "Nilton",
      ]);
      expect(root.querySelector("#responsible")?.textContent).toContain("Marcos");
    });

    it("keeps a responsible that is no longer an active mechanic", async () => {
      await render({ responsibleId: 9, responsibleName: "Antigo Mecânico" });

      expect(fixture.componentInstance.responsibleOptions().map((m) => m.name)).toEqual([
        "Marcos",
        "Nilton",
        "Antigo Mecânico",
      ]);
    });

    it("shows no responsible chosen by default", async () => {
      const root = await render({ responsibleId: null, responsibleName: null });

      expect(root.querySelector("#responsible")?.textContent).toContain("Sem responsável");
    });

    it("locks the picker once the order cannot be edited", async () => {
      const root = await render({ status: "WAITING_PARTS", responsibleId: 3, responsibleName: "Marcos" });

      expect(root.querySelector("#responsible")).toBeNull();
      expect(root.querySelector<HTMLInputElement>("#responsibleName")?.value).toBe("Marcos");
    });

    it("sends the chosen responsible when saving", async () => {
      await render({ responsibleId: 3, responsibleName: "Marcos" });
      serviceOrderService.update.and.returnValue(of({ id: 1, clientId: 5, vehicleId: 10 } as any));

      fixture.componentInstance.order.responsibleId = 4;
      fixture.componentInstance.onSubmit();

      expect(serviceOrderService.update).toHaveBeenCalledWith(
        1,
        jasmine.objectContaining({ responsibleId: 4 }),
      );
    });

    it("sends null to clear the responsible", async () => {
      await render({ responsibleId: 3, responsibleName: "Marcos" });
      serviceOrderService.update.and.returnValue(of({ id: 1, clientId: 5, vehicleId: 10 } as any));

      fixture.componentInstance.order.responsibleId = null;
      fixture.componentInstance.onSubmit();

      expect(serviceOrderService.update).toHaveBeenCalledWith(
        1,
        jasmine.objectContaining({ responsibleId: null }),
      );
    });

    it("does not clear the responsible when the order has none", async () => {
      await render({});
      serviceOrderService.update.and.returnValue(of({ id: 1, clientId: 5, vehicleId: 10 } as any));

      fixture.componentInstance.onSubmit();

      expect(serviceOrderService.update).toHaveBeenCalledWith(
        1,
        jasmine.objectContaining({ responsibleId: null }),
      );
    });

    it("warns when the mechanics cannot be loaded", async () => {
      userService.findMechanics.and.returnValue(throwError(() => new Error("boom")));

      await render({});

      expect(fixture.componentInstance.mechanics()).toEqual([]);
      expect(messages.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "warn", detail: "Não foi possível carregar os mecânicos" }),
      );
    });
  });

  describe("creating an order", () => {
    beforeEach(async () => configure("ADMIN", 1, null));

    it("lets the new order be opened with a responsible", async () => {
      const root = await render(null);
      expect(root.querySelector("#responsible")).not.toBeNull();

      serviceOrderService.create.and.returnValue(of({ id: 9, clientId: 5, vehicleId: 10 } as any));
      const component = fixture.componentInstance;
      component.order.clientId = 5;
      component.order.vehicleId = 10;
      component.order.responsibleId = 3;
      component.onSubmit();

      expect(serviceOrderService.create).toHaveBeenCalledWith(
        jasmine.objectContaining({ clientId: 5, vehicleId: 10, responsibleId: 3 }),
      );
    });
  });

  describe("as the responsible mechanic", () => {
    beforeEach(async () => configure("MECANICO", 3, "1"));

    const mine = { responsibleId: 3, responsibleName: "Marcos" };

    it("locks catalog service prices for the responsible mechanic", async () => {
      await render(mine);
      const component = fixture.componentInstance;
      component.serviceCatalog.set([{ id: 8, name: "Review", defaultPrice: 80 }]);
      component.openItemDialog();
      component.selectCatalogItem(8);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const input = document.body.querySelector<HTMLInputElement>('input#itemPrice');
      expect(input?.disabled).toBeTrue();
      component.selectCatalogItem(null);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(input?.disabled).toBeFalse();
    });

    it("does not load the mechanics nor offer the picker", async () => {
      const root = await render(mine);

      expect(userService.findMechanics).not.toHaveBeenCalled();
      expect(root.querySelector("#responsible")).toBeNull();
      expect(root.querySelector<HTMLInputElement>("#responsibleName")?.value).toBe("Marcos");
    });

    it("locks administrative fields and allows the intake checklist", async () => {
      const root = await render(mine);

      expect(root.querySelector<HTMLTextAreaElement>("#notes")?.disabled).toBeTrue();
      expect(root.querySelector<HTMLInputElement>("input#entryMileage")?.disabled).toBeTrue();
      expect(root.querySelector<HTMLInputElement>("input#discount")?.disabled).toBeTrue();
      expect(root.querySelector<HTMLTextAreaElement>("#reportedProblem")?.disabled).toBeFalse();
      expect(root.querySelector<HTMLInputElement>("#accessories")?.disabled).toBeTrue();
      expect(labels(root)).toContain("Salvar Alterações");
    });

    it("submits the mechanic checklist while preserving the other fields", async () => {
      await render({ ...mine, accessories: "Capacete", warrantyDays: 90, expectedDeliveryAt: "2026-12-23T14:30:00", items: [{ id: 1, type: "SERVICE", description: "Troca", quantity: 1, unitPrice: 50 }] });
      const component = fixture.componentInstance;
      serviceOrderService.update.and.returnValue(of({ ...component.order, reportedProblem: "Ruído" }));
      component.checklist.controls.reportedProblem.setValue("Ruído");
      component.checklist.controls.fuelLevel.setValue("HALF");
      component.onSubmit();
      expect(serviceOrderService.update).toHaveBeenCalledWith(1, jasmine.objectContaining({
        reportedProblem: "Ruído", fuelLevel: "HALF", accessories: "Capacete", warrantyDays: 90,
        expectedDeliveryAt: "2026-12-23T14:30:00", items: [],
      }));
    });

    it("keeps the items and the status actions of the order", async () => {
      const root = await render({
        ...mine,
        items: [{ id: 1, type: "SERVICE", description: "Troca", quantity: 1, unitPrice: 50, totalPrice: 50 }],
      });

      expect(labels(root)).toContain("Adicionar Item");
      expect(root.querySelector('button[aria-label="Remover item"]')).not.toBeNull();
      expect(labels(root)).toContain("Concluir");
      expect(labels(root)).toContain("Aguardando Peças");
    });

    it("never offers the direct cancellation nor the quote decision", async () => {
      const root = await render({ ...mine, status: "QUOTE" });

      expect(labels(root)).not.toContain("Cancelar OS");
      expect(labels(root)).not.toContain("Aprovar orçamento");
      expect(labels(root)).not.toContain("Recusar orçamento");
    });

    it("does not tell that the order is read only", async () => {
      const root = await render(mine);

      expect(root.textContent).not.toContain("Somente o mecânico responsável altera esta OS");
    });
  });

  describe("as another mechanic", () => {
    beforeEach(async () => configure("MECANICO", 3, "1"));

    it("can only read an order of another responsible", async () => {
      const root = await render({
        responsibleId: 4,
        responsibleName: "Nilton",
        items: [{ id: 1, type: "SERVICE", description: "Troca", quantity: 1, unitPrice: 50, totalPrice: 50 }],
      });

      expect(root.textContent).toContain("Somente o mecânico responsável altera esta OS");
      expect(root.querySelector<HTMLInputElement>("#responsibleName")?.value).toBe("Nilton");
      expect(labels(root)).not.toContain("Adicionar Item");
      expect(labels(root)).not.toContain("Concluir");
      expect(root.querySelector(".status-actions")).toBeNull();
      expect(root.querySelector('button[aria-label="Remover item"]')).toBeNull();
    });

    it("can only read an order without responsible", async () => {
      const root = await render({ responsibleId: null, responsibleName: null });

      expect(root.textContent).toContain("Somente o mecânico responsável altera esta OS");
      expect(root.querySelector<HTMLInputElement>("#responsibleName")?.value).toBe("Sem responsável");
      expect(labels(root)).not.toContain("Adicionar Item");
    });
  });

  describe("cancellation requests", () => {
    const pendingOrder = {
      responsibleId: 3,
      responsibleName: "Marcos",
      cancellationRequestPending: true,
      cancellationRequestReason: "Cliente desistiu",
      cancellationRequestedByUserName: "Marcos",
      cancellationRequestedAt: "2026-03-10T09:30:00",
    };

    describe("as the responsible mechanic", () => {
      beforeEach(async () => configure("MECANICO", 3, "1"));

      it("offers to request the cancellation instead of cancelling", async () => {
        const root = await render({ responsibleId: 3, responsibleName: "Marcos" });

        expect(labels(root)).toContain("Solicitar cancelamento");
        expect(labels(root)).not.toContain("Cancelar OS");
      });

      it("shows the pending request without the decision buttons", async () => {
        const root = await render(pendingOrder);

        expect(root.textContent).toContain("Cancelamento solicitado por");
        expect(root.querySelector("#cancellationReason")?.textContent).toBe("Cliente desistiu");
        expect(labels(root)).not.toContain("Solicitar cancelamento");
        expect(labels(root)).not.toContain("Aprovar cancelamento");
        expect(labels(root)).not.toContain("Negar cancelamento");
      });

      it("applies the order returned by the child component", async () => {
        await render({ responsibleId: 3, responsibleName: "Marcos" });

        fixture.componentInstance.onCancellationChange({
          id: 1,
          clientId: 5,
          vehicleId: 10,
          status: "IN_PROGRESS",
          responsibleId: 3,
          cancellationRequestPending: true,
        } as any);
        fixture.detectChanges();

        expect(fixture.componentInstance.order.cancellationRequestPending).toBeTrue();
        expect((fixture.nativeElement as HTMLElement).textContent).toContain(
          "Cancelamento solicitado por",
        );
      });

      it("lists the requests of the order", async () => {
        serviceOrderService.findCancellationRequests.and.returnValue(
          of([
            {
              id: 1,
              serviceOrderId: 1,
              reason: "Cliente desistiu",
              status: "DENIED",
              requestedByUserId: 3,
              requestedByUserName: "Marcos",
              requestedAt: "2026-03-10T09:30:00",
              decidedByUserId: 1,
              decidedByUserName: "Administrador",
              decidedAt: "2026-03-10T10:00:00",
              decisionReason: "Peça instalada",
            },
          ]),
        );

        const root = await render({ responsibleId: 3, responsibleName: "Marcos" });

        expect(serviceOrderService.findCancellationRequests).toHaveBeenCalledWith(1);
        expect(root.textContent).toContain("Solicitações de cancelamento");
        expect(root.textContent).toContain("Negada");
        expect(root.textContent).toContain("Peça instalada");
      });
    });

    describe("as another mechanic", () => {
      beforeEach(async () => configure("MECANICO", 4, "1"));

      it("cannot request the cancellation of an order of another responsible", async () => {
        const root = await render({ responsibleId: 3, responsibleName: "Marcos" });

        expect(labels(root)).not.toContain("Solicitar cancelamento");
      });
    });

    describe("as an operator", () => {
      beforeEach(async () => configure("OPERADOR", 2, "1"));

      it("offers to decide a pending request", async () => {
        const root = await render(pendingOrder);

        expect(labels(root)).toContain("Aprovar cancelamento");
        expect(labels(root)).toContain("Negar cancelamento");
        expect(labels(root)).toContain("Cancelar OS");
      });

      it("does not offer to request a cancellation", async () => {
        const root = await render({ responsibleId: 3, responsibleName: "Marcos" });

        expect(labels(root)).not.toContain("Solicitar cancelamento");
        expect(labels(root)).not.toContain("Aprovar cancelamento");
      });
    });
  });
});
