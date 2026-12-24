import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { WritableSignal, signal } from "@angular/core";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { HttpErrorResponse } from "@angular/common/http";
import { Subject, of, throwError } from "rxjs";
import { MessageService } from "primeng/api";

import { ServiceOrderPaymentsComponent } from "./service-order-payments.component";
import { Payment, PaymentReversalRequest, PaymentService } from "../../../core/services/payment.service";
import { ServiceOrder, ServiceOrderService } from "../../../core/services/service-order.service";
import { AuthService, User } from "../../../core/services/auth.service";
import { providePtBrLocale } from "../../../core/config/locale";

const userWithRole = (role: User["role"]): User => ({
  id: 1,
  name: "Usuário",
  email: "usuario@suaoficina.example",
  role,
  active: true,
  canReversePayments: role === "OPERADOR",
});

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  id: 1,
  serviceOrderId: 9,
  amount: 100,
  method: "PIX",
  paidAt: "2026-12-01T10:00:00",
  userId: 1,
  userName: "Administrador Demo",
  createdAt: "2026-12-01T10:00:00",
  reversed: false,
  reversalRequestPending: false,
  reversedAt: null,
  reversedByUserId: null,
  reversedByUserName: null,
  reversalReason: null,
  ...overrides,
});

const completedOrder = (overrides: Partial<ServiceOrder> = {}): ServiceOrder => ({
  id: 9,
  clientId: 1,
  vehicleId: 1,
  status: "COMPLETED",
  totalAmount: 300,
  paymentStatus: "PARTIAL",
  paidAmount: 100,
  remainingAmount: 200,
  items: [],
  ...overrides,
});

const httpError = (message: string, errors?: Record<string, string>) =>
  new HttpErrorResponse({ status: 400, error: { message, errors } });

describe("ServiceOrderPaymentsComponent", () => {
  let fixture: ComponentFixture<ServiceOrderPaymentsComponent>;
  let component: ServiceOrderPaymentsComponent;
  let paymentService: jasmine.SpyObj<PaymentService>;
  let serviceOrderService: jasmine.SpyObj<ServiceOrderService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let currentUser: WritableSignal<User | null>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const render = (order: ServiceOrder, payments: Payment[] = [payment()]): HTMLElement => {
    paymentService.findByOrder.and.returnValue(of(payments));
    fixture.componentRef.setInput("order", order);
    fixture.detectChanges();
    return root();
  };

  const text = (selector: string): string =>
    (root().querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();

  const buttonByLabel = (label: string): HTMLButtonElement | undefined =>
    Array.from(root().querySelectorAll("button")).find(
      (button) => (button.textContent ?? "").trim() === label,
    );

  const reverseButtons = (): HTMLButtonElement[] =>
    Array.from(root().querySelectorAll<HTMLButtonElement>('button[aria-label="Estornar pagamento"]'));

  it("offers a receipt only for valid payments", () => {
    render(completedOrder(), [payment(), payment({ id: 2, reversed: true })]);
    const links = root().querySelectorAll('a[href*="/receipt"]');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute("href")).toBe("/service-orders/9/payments/1/receipt");
  });

  const click = (button: HTMLButtonElement | undefined): void => {
    button?.click();
    fixture.detectChanges();
  };

  const fillRegisterForm = (value: {
    amount?: number | null;
    method?: "CASH" | "PIX" | "CREDIT_CARD" | "DEBIT_CARD" | null;
    paidAt?: string;
  }): void => {
    component.registerForm.patchValue(value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    paymentService = jasmine.createSpyObj("PaymentService", ["findByOrder", "register", "reverse", "listByOrder", "requestReversal", "approve", "deny"]);
    paymentService.listByOrder.and.returnValue(of([]));
    serviceOrderService = jasmine.createSpyObj("ServiceOrderService", ["findById"]);
    messageService = jasmine.createSpyObj("MessageService", ["add"]);
    currentUser = signal<User | null>(userWithRole("OPERADOR"));

    await TestBed.configureTestingModule({
      imports: [ServiceOrderPaymentsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        providePtBrLocale(),
        { provide: PaymentService, useValue: paymentService },
        { provide: ServiceOrderService, useValue: serviceOrderService },
        { provide: MessageService, useValue: messageService },
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ServiceOrderPaymentsComponent);
    component = fixture.componentInstance;
  });

  afterEach(async () => {
    component.showRegisterDialog.set(false);
    component.showReverseDialog.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  describe("summary and list", () => {
    it("shows the payment status, the total, the paid and the remaining amounts", () => {
      render(completedOrder());

      expect(text("app-payment-status-tag .p-tag")).toBe("Parcial");
      expect(text(".payment-total")).toContain("300,00");
      expect(text(".payment-paid")).toContain("100,00");
      expect(text(".payment-remaining")).toContain("200,00");
    });

    it("shows the paid status for a fully paid order", () => {
      render(completedOrder({ paymentStatus: "PAID", paidAmount: 300, remainingAmount: 0 }));

      expect(text("app-payment-status-tag .p-tag")).toBe("Paga");
      expect(text(".payment-remaining")).toContain("0,00");
    });

    it("loads the payments of the order on init", () => {
      render(completedOrder());

      expect(paymentService.findByOrder).toHaveBeenCalledOnceWith(9);
      expect(root().querySelectorAll("tbody tr").length).toBe(1);
      expect(text("tbody tr")).toContain("Pix");
      expect(text("tbody tr")).toContain("Administrador Demo");
      expect(text("tbody tr")).toContain("100,00");
    });

    it("tells when there are no payments", () => {
      render(completedOrder({ paymentStatus: "UNPAID", paidAmount: 0, remainingAmount: 300 }), []);

      expect(text("tbody")).toContain("Nenhum pagamento registrado");
    });

    it("marks a reversed payment with its reason, who reversed it and when", () => {
      render(completedOrder(), [
        payment({
          id: 2,
          reversed: true,
          reversedAt: "2026-12-02T09:30:00",
          reversedByUserId: 2,
          reversedByUserName: "Operador Demo",
          reversalReason: "Valor digitado errado",
        }),
        payment({ id: 3, amount: 100, method: "CASH" }),
      ]);

      const rows = root().querySelectorAll("tbody tr");
      expect(rows[0].classList).toContain("reversed-row");
      expect(rows[0].textContent).toContain("Estornado");
      expect(rows[0].textContent).toContain("Valor digitado errado");
      expect(rows[0].textContent).toContain("Operador Demo");
      expect(rows[0].textContent).toContain("02/12/2026 09:30");
      expect(rows[1].classList).not.toContain("reversed-row");
      expect(rows[1].textContent).toContain("Dinheiro");
      expect(rows[1].textContent).not.toContain("Estornado");
    });

    it("shows an alert and a toast when the payments cannot be loaded", () => {
      paymentService.findByOrder.and.returnValue(
        throwError(() => httpError("Erro ao listar")),
      );
      fixture.componentRef.setInput("order", completedOrder());
      fixture.detectChanges();

      expect(root().querySelector(".payment-error")?.textContent).toContain(
        "Não foi possível carregar os pagamentos",
      );
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Erro ao listar" }),
      );
    });
  });

  describe("permissions", () => {
    for (const role of ["ADMIN", "OPERADOR"] as const) {
      it(`offers to register and to reverse payments to ${role}`, () => {
        currentUser.set(userWithRole(role));
        render(completedOrder(), [
          payment({ id: 1 }),
          payment({ id: 2, reversed: true, reversalReason: "Erro", reversedByUserName: "X" }),
        ]);

        expect(buttonByLabel("Registrar pagamento")).toBeDefined();
        expect(reverseButtons().length).toBe(1);
      });
    }

    it("hides the payment panel from a mechanic", () => {
      currentUser.set(userWithRole("MECANICO"));
      render(completedOrder());

      expect(buttonByLabel("Registrar pagamento")).toBeUndefined();
      expect(reverseButtons().length).toBe(0);
      expect(root().querySelector('a[href*="/receipt"]')).toBeNull();
      expect(paymentService.findByOrder).not.toHaveBeenCalled();
      expect(paymentService.listByOrder).not.toHaveBeenCalled();
    });

    it("hides the actions when nobody is logged in", () => {
      currentUser.set(null);
      render(completedOrder());

      expect(buttonByLabel("Registrar pagamento")).toBeUndefined();
      expect(reverseButtons().length).toBe(0);
    });

    it("does not offer a new payment when nothing remains, but still offers the reversal", () => {
      render(completedOrder({ paymentStatus: "PAID", paidAmount: 300, remainingAmount: 0 }));

      expect(buttonByLabel("Registrar pagamento")).toBeUndefined();
      expect(reverseButtons().length).toBe(1);
    });

    it("does not offer any action when the order is not completed", () => {
      render(completedOrder({ status: "OPEN", paymentStatus: null, remainingAmount: null }), []);

      expect(buttonByLabel("Registrar pagamento")).toBeUndefined();
      expect(reverseButtons().length).toBe(0);
    });
  });

  describe("reversal requests", () => {
    const request: PaymentReversalRequest = {
      id: 5, orderId: 9, paymentId: 1, amount: 100, method: "PIX", reason: "Engano",
      status: "PENDING", requestedBy: { id: 2, name: "Operador" },
      requestedAt: "2026-12-01T10:00:00", decidedBy: null, decidedAt: null, denialReason: null,
    };

    it("requires a valid reason from an operator without direct permission", () => {
      currentUser.set({ ...userWithRole("OPERADOR"), canReversePayments: false });
      render(completedOrder());
      expect(reverseButtons().length).toBe(0);
      click(buttonByLabel("Solicitar estorno"));
      component.reverse();
      component.reverseForm.setValue({ reason: "a".repeat(256) });
      component.reverse();
      expect(paymentService.requestReversal).not.toHaveBeenCalled();
      paymentService.requestReversal.and.returnValue(of(request));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      component.reverseForm.setValue({ reason: " Engano " });
      component.reverse();
      expect(paymentService.requestReversal).toHaveBeenCalledOnceWith(9, 1, "Engano");
      expect(paymentService.reverse).not.toHaveBeenCalled();
    });

    it("shows the request API conflict and keeps the dialog open", () => {
      currentUser.set({ ...userWithRole("OPERADOR"), canReversePayments: false });
      render(completedOrder());
      component.openReverseDialog(payment());
      component.reverseForm.setValue({ reason: "Engano" });
      paymentService.requestReversal.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { message: "Já existe uma solicitação de estorno pendente para este pagamento" },
      })));
      component.reverse();
      expect(component.showReverseDialog()).toBeTrue();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: "error", detail: "Já existe uma solicitação de estorno pendente para este pagamento",
      }));
    });

    it("disables reversal while pending and lets the admin approve", () => {
      currentUser.set(userWithRole("ADMIN"));
      paymentService.listByOrder.and.returnValue(of([request]));
      paymentService.approve.and.returnValue(of({ ...request, status: "APPROVED" }));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      render(completedOrder(), [payment({ reversalRequestPending: true })]);
      expect(reverseButtons()[0].disabled).toBeTrue();
      click(buttonByLabel("Aprovar estorno"));
      expect(paymentService.approve).toHaveBeenCalledOnceWith(5);
      expect(serviceOrderService.findById).toHaveBeenCalledWith(9);
    });

    it("lets the admin deny with a reason", () => {
      currentUser.set(userWithRole("ADMIN"));
      paymentService.listByOrder.and.returnValue(of([request]));
      paymentService.deny.and.returnValue(of({ ...request, status: "DENIED" }));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      render(completedOrder(), [payment({ reversalRequestPending: true })]);
      component.openDenyDialog(request);
      component.reverseForm.setValue({ reason: "Motivo" });
      component.reverse();
      expect(paymentService.deny).toHaveBeenCalledOnceWith(5, "Motivo");
    });
  });

  describe("register dialog", () => {
    beforeEach(() => {
      render(completedOrder());
      click(buttonByLabel("Registrar pagamento"));
    });

    it("opens with the remaining amount as the suggested value", () => {
      expect(root().querySelector("#paymentAmount")).not.toBeNull();
      expect(component.registerForm.controls.amount.value).toBe(200);
      expect(component.registerForm.controls.method.value).toBeNull();
      expect(component.maxPaidAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    });

    it("requires the payment method", () => {
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).not.toHaveBeenCalled();
      expect(root().textContent).toContain("Informe a forma de pagamento");
    });

    it("requires the amount", () => {
      fillRegisterForm({ amount: null, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).not.toHaveBeenCalled();
      expect(root().textContent).toContain("Informe o valor");
    });

    it("refuses an amount of zero", () => {
      fillRegisterForm({ amount: 0, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).not.toHaveBeenCalled();
      expect(root().textContent).toContain("O valor deve ser maior que zero");
    });

    it("refuses an amount above the remaining value", () => {
      fillRegisterForm({ amount: 200.01, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).not.toHaveBeenCalled();
      expect(root().textContent).toContain("O valor não pode ser maior que o restante da OS");
    });

    it("accepts the whole remaining amount", () => {
      paymentService.register.and.returnValue(of(payment({ amount: 200 })));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      fillRegisterForm({ amount: 200, method: "CREDIT_CARD" });
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).toHaveBeenCalledOnceWith(9, { amount: 200, method: "CREDIT_CARD" }, jasmine.any(String));
    });

    it("sends the optional payment date as a local date-time", () => {
      paymentService.register.and.returnValue(of(payment()));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      fillRegisterForm({ amount: 50, method: "CASH", paidAt: "2026-12-01T10:30" });
      click(buttonByLabel("Registrar"));

      expect(paymentService.register).toHaveBeenCalledOnceWith(9, {
        amount: 50,
        method: "CASH",
        paidAt: "2026-12-01T10:30:00",
      }, jasmine.any(String));
    });

    it("refreshes the payments and the summary and closes the dialog after registering", () => {
      paymentService.register.and.returnValue(of(payment({ id: 5, amount: 200 })));
      serviceOrderService.findById.and.returnValue(
        of(completedOrder({ paymentStatus: "PAID", paidAmount: 300, remainingAmount: 0 })),
      );
      paymentService.findByOrder.and.returnValue(
        of([payment(), payment({ id: 5, amount: 200, method: "CARD" })]),
      );
      fillRegisterForm({ amount: 200, method: "CREDIT_CARD" });
      click(buttonByLabel("Registrar"));

      expect(component.showRegisterDialog()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success", detail: "Pagamento registrado" }),
      );
      expect(serviceOrderService.findById).toHaveBeenCalledWith(9);
      expect(text("app-payment-status-tag .p-tag")).toBe("Paga");
      expect(text(".payment-remaining")).toContain("0,00");
      expect(root().querySelectorAll("tbody tr").length).toBe(2);
      expect(buttonByLabel("Registrar pagamento")).toBeUndefined();
    });

    it("shows the message of the API and keeps the dialog open when it refuses the payment", () => {
      paymentService.register.and.returnValue(
        throwError(() => httpError("Só é possível registrar pagamento em OS concluída")),
      );
      fillRegisterForm({ amount: 10, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(component.showRegisterDialog()).toBeTrue();
      expect(component.saving()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "error",
          detail: "Só é possível registrar pagamento em OS concluída",
        }),
      );
    });

    it("shows the field messages of the API next to the field", () => {
      paymentService.register.and.returnValue(
        throwError(() =>
          httpError("Campos inválidos", { amount: "Valor deve ter no máximo 2 casas decimais" }),
        ),
      );
      fillRegisterForm({ amount: 10, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(root().querySelector("app-form-field small")?.textContent).toContain(
        "Valor deve ter no máximo 2 casas decimais",
      );
    });

    it("falls back to a generic message when the API sends none", () => {
      paymentService.register.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      fillRegisterForm({ amount: 10, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível registrar o pagamento" }),
      );
    });

    it("does not send the payment twice while it is being saved", () => {
      const pending = new Subject<Payment>();
      paymentService.register.and.returnValue(pending);
      fillRegisterForm({ amount: 10, method: "PIX" });
      component.register();
      component.register();
      fixture.detectChanges();

      expect(paymentService.register).toHaveBeenCalledTimes(1);
      expect(component.saving()).toBeTrue();
      expect(buttonByLabel("Registrar")?.disabled).toBeTrue();

      pending.error(new HttpErrorResponse({ status: 0 }));
      fixture.detectChanges();
      expect(buttonByLabel("Registrar")?.disabled).toBeFalse();
    });

    it("reuses the key after a network error and generates a new key when reopened after success", () => {
      paymentService.register.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      fillRegisterForm({ amount: 10, method: "PIX" });
      click(buttonByLabel("Registrar"));
      const firstKey = paymentService.register.calls.mostRecent().args[2];
      expect(firstKey).toMatch(/^[A-Za-z0-9_-]{1,64}$/);

      paymentService.register.and.returnValue(of(payment()));
      serviceOrderService.findById.and.returnValue(of(completedOrder()));
      click(buttonByLabel("Registrar"));
      expect(paymentService.register.calls.mostRecent().args[2]).toBe(firstKey);
      expect(component.showRegisterDialog()).toBeFalse();

      component.openRegisterDialog();
      fillRegisterForm({ amount: 10, method: "PIX" });
      component.register();
      expect(paymentService.register.calls.mostRecent().args[2]).not.toBe(firstKey);
    });

    for (const { status, message } of [
      { status: 409, message: "Chave de idempotência já usada com outros dados" },
      { status: 400, message: "A data do pagamento não pode ser anterior à criação da ordem de serviço" },
    ]) {
      it(`shows the API message for HTTP ${status}`, () => {
        paymentService.register.and.returnValue(throwError(() => new HttpErrorResponse({ status, error: { message } })));
        fillRegisterForm({ amount: 10, method: "PIX" });
        click(buttonByLabel("Registrar"));

        expect(component.showRegisterDialog()).toBeTrue();
        expect(component.saving()).toBeFalse();
        expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error", detail: message }));
      });
    }

    it("reports when the order cannot be refreshed after registering", () => {
      paymentService.register.and.returnValue(of(payment()));
      serviceOrderService.findById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      fillRegisterForm({ amount: 10, method: "PIX" });
      click(buttonByLabel("Registrar"));

      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível atualizar os valores da OS" }),
      );
    });

    it("closes the dialog without sending anything on cancel", () => {
      click(buttonByLabel("Cancelar"));

      expect(component.showRegisterDialog()).toBeFalse();
      expect(paymentService.register).not.toHaveBeenCalled();
    });
  });

  describe("reverse dialog", () => {
    beforeEach(() => {
      render(completedOrder(), [payment({ id: 4, amount: 100, method: "CARD" })]);
      click(reverseButtons()[0]);
    });

    it("names the payment being reversed", () => {
      expect(component.showReverseDialog()).toBeTrue();
      expect(component.paymentToReverse()?.id).toBe(4);
      expect(text("p-dialog .text-muted")).toContain("100,00");
      expect(text("p-dialog .text-muted")).toContain("Cartão");
    });

    it("requires a reason", () => {
      click(buttonByLabel("Estornar pagamento"));

      expect(paymentService.reverse).not.toHaveBeenCalled();
      expect(root().textContent).toContain("Informe o motivo do estorno");
    });

    it("does not accept a reason made only of spaces", () => {
      component.reverseForm.setValue({ reason: "    " });
      click(buttonByLabel("Estornar pagamento"));

      expect(paymentService.reverse).not.toHaveBeenCalled();
      expect(root().textContent).toContain("Informe o motivo do estorno");
    });

    it("limits the reason to 255 characters", () => {
      expect(root().querySelector<HTMLTextAreaElement>("#reversalReason")?.maxLength).toBe(255);
      component.reverseForm.setValue({ reason: "a".repeat(256) });
      click(buttonByLabel("Estornar pagamento"));

      expect(paymentService.reverse).not.toHaveBeenCalled();
      expect(root().textContent).toContain("O motivo deve ter no máximo 255 caracteres");
    });

    it("reverses the payment with the trimmed reason and refreshes the order", () => {
      paymentService.reverse.and.returnValue(of(payment({ id: 4, reversed: true })));
      serviceOrderService.findById.and.returnValue(
        of(completedOrder({ paymentStatus: "UNPAID", paidAmount: 0, remainingAmount: 300 })),
      );
      paymentService.findByOrder.and.returnValue(
        of([
          payment({
            id: 4,
            reversed: true,
            reversalReason: "Valor errado",
            reversedByUserName: "Operador Demo",
            reversedAt: "2026-12-02T09:30:00",
          }),
        ]),
      );
      component.reverseForm.setValue({ reason: "  Valor errado  " });
      click(buttonByLabel("Estornar pagamento"));

      expect(paymentService.reverse).toHaveBeenCalledOnceWith(9, 4, "Valor errado");
      expect(component.showReverseDialog()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success", detail: "Pagamento estornado" }),
      );
      expect(text("app-payment-status-tag .p-tag")).toBe("Não paga");
      expect(root().querySelector("tbody tr")?.classList).toContain("reversed-row");
      expect(reverseButtons().length).toBe(0);
    });

    it("shows the message of the API and keeps the dialog open when the reversal fails", () => {
      paymentService.reverse.and.returnValue(throwError(() => httpError("Pagamento já estornado")));
      component.reverseForm.setValue({ reason: "Engano" });
      click(buttonByLabel("Estornar pagamento"));

      expect(component.showReverseDialog()).toBeTrue();
      expect(component.reversing()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Pagamento já estornado" }),
      );
    });

    it("shows the reason message of the API next to the field", () => {
      paymentService.reverse.and.returnValue(
        throwError(() => httpError("Campos inválidos", { reason: "Motivo do estorno é obrigatório" })),
      );
      component.reverseForm.setValue({ reason: "Engano" });
      click(buttonByLabel("Estornar pagamento"));

      expect(root().querySelector("app-form-field small")?.textContent).toContain(
        "Motivo do estorno é obrigatório",
      );
    });

    it("does not send the reversal twice while it is being saved", () => {
      const pending = new Subject<Payment>();
      paymentService.reverse.and.returnValue(pending);
      component.reverseForm.setValue({ reason: "Engano" });
      component.reverse();
      component.reverse();

      expect(paymentService.reverse).toHaveBeenCalledTimes(1);
    });

    it("keeps the payment untouched when the dialog is dismissed", () => {
      click(buttonByLabel("Voltar"));

      expect(component.showReverseDialog()).toBeFalse();
      expect(paymentService.reverse).not.toHaveBeenCalled();
    });
  });

  it("does not reverse anything when no payment was chosen", () => {
    render(completedOrder());
    component.reverseForm.setValue({ reason: "Engano" });
    component.reverse();

    expect(paymentService.reverse).not.toHaveBeenCalled();
  });

  it("ignores a refreshed order of another order", () => {
    render(completedOrder());
    paymentService.register.and.returnValue(of(payment()));
    serviceOrderService.findById.and.returnValue(of(completedOrder({ remainingAmount: 5 })));
    component.openRegisterDialog();
    component.registerForm.patchValue({ amount: 5, method: "PIX" });
    component.register();
    expect(component.remaining()).toBe(5);

    fixture.componentRef.setInput("order", completedOrder({ id: 10, remainingAmount: 77 }));

    expect(component.remaining()).toBe(77);
  });
});
