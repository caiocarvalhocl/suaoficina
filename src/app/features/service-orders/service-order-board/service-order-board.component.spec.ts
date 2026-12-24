import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { CdkDrag, CdkDropList } from "@angular/cdk/drag-drop";
import { provideRouter } from "@angular/router";
import { MessageService } from "primeng/api";
import { of, throwError } from "rxjs";
import { AuthService, User } from "@core/services/auth.service";
import { WritableSignal } from "@angular/core";
import { demoUser, provideSignedInAs } from "@core/auth/permission.testing";
import { ServiceOrder, ServiceOrderService, ServiceOrderStatus } from "@core/services/service-order.service";
import { emptyFilters } from "@shared/filters/filter-fields";
import { toIsoDate } from "@shared/utils/revenue-period.util";
import { SERVICE_ORDER_DEFAULT_SORT, SERVICE_ORDER_FILTER_SCHEMA } from "../service-order-list/service-order-list.filters";
import { ServiceOrderBoardComponent } from "./service-order-board.component";

describe("ServiceOrderBoardComponent", () => {
  let fixture: ComponentFixture<ServiceOrderBoardComponent>;
  let component: ServiceOrderBoardComponent;
  let service: jasmine.SpyObj<ServiceOrderService>;
  let messages: jasmine.Spy;
  const filters = emptyFilters(SERVICE_ORDER_FILTER_SCHEMA);
  const order: ServiceOrder = {
    id: 1, status: "OPEN", clientId: 1, vehicleId: 1, clientName: "Maria",
    vehiclePlate: "ABC1D23", vehicleModel: "CG 160", responsibleId: 1,
    responsibleName: "João", totalAmount: 150, costAmount: 123, marginAmount: 27,
    createdAt: "2026-12-01T10:00:00", cancellationRequestPending: true,
  };

  beforeEach(() => {
    service = jasmine.createSpyObj("ServiceOrderService", ["findAll", "changeStatus", "approve"]);
    service.findAll.and.callFake((query) => {
      const content = query?.status === order.status ? [order] : [];
      return of({ content, totalElements: content.length, totalPages: 1, number: 0, size: 20 });
    });
    service.changeStatus.and.returnValue(of({ ...order, status: "IN_PROGRESS" }));
    TestBed.configureTestingModule({
      imports: [ServiceOrderBoardComponent],
      providers: [provideRouter([]), provideSignedInAs("ADMIN"), MessageService,
        { provide: ServiceOrderService, useValue: service }],
    });
    messages = spyOn(TestBed.inject(MessageService), "add");
    fixture = TestBed.createComponent(ServiceOrderBoardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput("filters", filters);
    fixture.componentRef.setInput("sort", SERVICE_ORDER_DEFAULT_SORT);
    fixture.detectChanges();
  });

  function changeStatusFilter(status: ServiceOrderStatus | null): void {
    fixture.componentRef.setInput("filters", { ...filters, status });
    fixture.detectChanges();
  }

  function drop(target: ServiceOrderStatus): void {
    const source = fixture.debugElement.query(By.directive(CdkDrag)).injector.get(CdkDrag<ServiceOrder>);
    const lists = fixture.debugElement.queryAll(By.directive(CdkDropList))
      .map((element) => element.injector.get(CdkDropList<ServiceOrderStatus>));
    const previousContainer = lists.find((list) => list.data === "OPEN")!;
    const container = lists.find((list) => list.data === target)!;
    component.drop({
      item: source, previousContainer, container, previousIndex: 0, currentIndex: 0,
      isPointerOverContainer: true, distance: { x: 0, y: 0 }, dropPoint: { x: 0, y: 0 },
      event: new MouseEvent("mouseup"),
    });
  }

  it("loads the default columns separately and keeps the date limit out of other queries", () => {
    expect(component.columns().map((column) => column.status)).toEqual(["QUOTE", "OPEN", "IN_PROGRESS", "WAITING_PARTS", "COMPLETED"]);
    expect(service.findAll).toHaveBeenCalledTimes(5);
    const today = new Date();
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    expect(service.findAll).toHaveBeenCalledWith(jasmine.objectContaining({
      status: "COMPLETED", completedFrom: toIsoDate(from), completedTo: toIsoDate(today),
    }));
    expect(service.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ status: "OPEN", completedFrom: null }));
  });

  it("shows only the selected status and restores defaults when cleared", () => {
    changeStatusFilter("CANCELLED");
    expect(component.columns().map((column) => column.status)).toEqual(["CANCELLED"]);
    changeStatusFilter("REJECTED");
    expect(component.columns().map((column) => column.status)).toEqual(["REJECTED"]);
    changeStatusFilter(null);
    expect(component.columns().length).toBe(5);
  });

  it("shows only active statuses in the active board view", () => {
    fixture.componentRef.setInput("activeOnly", true);
    fixture.detectChanges();
    expect(component.columns().map(column => column.status)).toEqual(["OPEN", "IN_PROGRESS", "WAITING_PARTS"]);
  });

  it("respects the explicit completion period", () => {
    fixture.componentRef.setInput("filters", { ...filters, completedFrom: "2025-01-01" });
    fixture.detectChanges();
    expect(service.findAll).toHaveBeenCalledWith(jasmine.objectContaining({
      status: "COMPLETED", completedFrom: "2025-01-01", completedTo: null,
    }));
  });

  it("emits the link to all completed orders", () => {
    spyOn(component.viewAllCompleted, "emit");
    const button = Array.from(fixture.nativeElement.querySelectorAll("button") as NodeListOf<HTMLButtonElement>)
      .find((element) => element.textContent?.includes("Ver todas"))!;
    button.click();
    expect(component.viewAllCompleted.emit).toHaveBeenCalled();
  });

  it("shows the addendum badge only when the payload contains pending items", () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).not.toContain("Aditivo pendente");
    service.findAll.and.callFake(query => {
      const content = query?.status === "OPEN" ? [{ ...order, hasPendingAddendum: true }] : [];
      return of({ content, totalElements: content.length, totalPages: 1, number: 0, size: 20 });
    });
    component.ngOnChanges();
    fixture.detectChanges();
    expect(root.querySelector(".order-card")?.textContent).toContain("Aditivo pendente");
  });

  it("shows card details without cost or margin", () => {
    const card = fixture.nativeElement.querySelector(".order-card") as HTMLElement;
    expect(card.textContent).toContain("Maria");
    expect(card.textContent).toContain("CG 160");
    expect(card.textContent).toContain("ABC1D23");
    expect(card.textContent).toContain("João");
    expect(card.textContent).toContain("Cancelamento solicitado");
    expect(card.textContent).not.toContain("123");
    expect(card.textContent).not.toContain("27");
    expect(card.querySelector("a")?.getAttribute("href")).toBe("/service-orders/1");
  });

  it("moves an order using the status service and reloads", () => {
    drop("IN_PROGRESS");
    expect(service.changeStatus).toHaveBeenCalledWith(1, "IN_PROGRESS");
    expect(service.findAll).toHaveBeenCalledTimes(10);
  });

  it("rejects an invalid drop with the API transition message", () => {
    drop("COMPLETED");
    expect(service.changeStatus).not.toHaveBeenCalled();
    expect(messages).toHaveBeenCalledWith(jasmine.objectContaining({
      detail: "Transição inválida: OPEN → COMPLETED",
    }));
    expect(component.columns()[1].orders).toEqual([order]);
  });

  it("blocks entry into invalid columns and reports the attempted drop", () => {
    const source = fixture.debugElement.query(By.directive(CdkDrag)).injector.get(CdkDrag<ServiceOrder>);
    const lists = fixture.debugElement.queryAll(By.directive(CdkDropList))
      .map((element) => element.injector.get(CdkDropList<ServiceOrderStatus>));
    expect(component.canEnter(source, lists[2])).toBeTrue();
    expect(component.canEnter(source, lists[3])).toBeFalse();
    const section = fixture.nativeElement.querySelector('[data-board-status="COMPLETED"]') as HTMLElement;
    spyOn(document, "elementFromPoint").and.returnValue(section);
    component.dragEnded({
      source, distance: { x: 10, y: 0 }, dropPoint: { x: 10, y: 0 },
      event: new MouseEvent("mouseup"),
    });
    expect(messages).toHaveBeenCalledWith(jasmine.objectContaining({
      detail: "Transição inválida: OPEN → COMPLETED",
    }));
  });

  it("offers the same valid move through the keyboard control", () => {
    const select = fixture.nativeElement.querySelector(".move-select") as HTMLSelectElement;
    select.value = "IN_PROGRESS";
    select.dispatchEvent(new Event("change"));
    expect(service.changeStatus).toHaveBeenCalledWith(1, "IN_PROGRESS");
  });

  it("keeps the card when the API rejects the move", () => {
    service.changeStatus.and.returnValue(throwError(() => ({ error: { message: "Erro de validação" } })));
    drop("IN_PROGRESS");
    expect(messages).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "Erro de validação" }));
    expect(component.columns()[1].orders).toEqual([order]);
    expect(component.moving()).toBeFalse();
  });

  it("shows handles only for users allowed to move the order", () => {
    const user = TestBed.inject(AuthService).currentUser as WritableSignal<User | null>;
    const setUser = (role: "ADMIN" | "OPERADOR" | "MECANICO", id: number) => {
      user.set(demoUser(role, id));
      fixture.detectChanges();
    };
    expect(component.targets(order)).toEqual(["IN_PROGRESS"]);
    setUser("OPERADOR", 2);
    expect(component.targets(order)).toEqual(["IN_PROGRESS"]);
    setUser("MECANICO", 2);
    expect(fixture.nativeElement.querySelector(".drag-handle")).toBeNull();
    setUser("MECANICO", 1);
    expect(fixture.nativeElement.querySelector(".drag-handle")).not.toBeNull();
  });

  it("loads the next page of a column without reloading the others", () => {
    service.findAll.and.returnValue(of({
      content: [{ ...order, id: 2 }],
      totalElements: 2, totalPages: 2, number: 1, size: 20,
    }));
    component.loadMore(component.columns()[1]);
    expect(service.findAll).toHaveBeenCalledTimes(6);
    expect(service.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ status: "OPEN", page: 1 }));
    expect(component.columns()[1].orders.map((item) => item.id)).toEqual([1, 2]);
  });
});
