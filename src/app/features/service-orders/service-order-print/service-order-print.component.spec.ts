import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ServiceOrderPrintComponent } from "./service-order-print.component";
import { ServiceOrder } from "@core/services/service-order.service";
import { WorkshopIdentity } from "@core/config/workshop";

describe("ServiceOrderPrintComponent", () => {
  let fixture: ComponentFixture<ServiceOrderPrintComponent>;

  const order: ServiceOrder = {
    id: 42,
    clientId: 3,
    clientName: "Carlos Almeida",
    vehicleId: 7,
    vehiclePlate: "ABC1D23",
    vehicleModel: "Honda CG 160",
    status: "COMPLETED",
    entryMileage: 15000,
    servicesAmount: 80,
    partsAmount: 120,
    discountAmount: 20,
    totalAmount: 180,
    notes: "Cliente aguardou no local",
    createdAt: "2024-05-10T10:30:00",
    completedAt: "2024-05-11T16:45:00",
    items: [
      { id: 1, type: "SERVICE", description: "Troca de óleo", quantity: 1, unitPrice: 80, totalPrice: 80 },
      { id: 2, type: "PART", description: "Filtro de óleo", quantity: 2, unitPrice: 60, totalPrice: 120 },
    ],
  };

  const workshop: WorkshopIdentity = {
    name: "Oficina Teste",
    address: "Rua das Motos, 100",
    phone: "(11) 1234-5678",
    cnpj: "00.000.000/0001-00",
  };

  const render = (value: ServiceOrder, identity?: WorkshopIdentity): HTMLElement => {
    fixture.componentRef.setInput("order", value);
    if (identity) {
      fixture.componentRef.setInput("workshop", identity);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const text = (root: HTMLElement): string => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    while (walker.nextNode()) {
      const part = walker.currentNode.textContent?.trim();
      if (part) {
        parts.push(part);
      }
    }
    return parts.join(" ");
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ServiceOrderPrintComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(ServiceOrderPrintComponent);
  });

  it("identifies pending items and separates the proposed total", () => {
    const root = render({
      ...order, status: "OPEN", hasPendingAddendum: true, pendingAddendumTotal: 120,
      items: order.items?.map(item => ({ ...item, pendingApproval: item.id === 2 })),
    });
    expect(text(root)).toContain("Aguardando aprovação");
    expect(text(root)).toContain("Subtotal dos itens já aprovados");
    expect(text(root)).toContain("Total com aditivo pendente");
    expect(text(root)).not.toContain(order.notes!);
  });

  it("prints the intake checklist, delivery, warranty and signature", () => {
    const content = text(render({
      ...order, reportedProblem: "Ruído", fuelLevel: "HALF", accessories: "Capacete",
      expectedDeliveryAt: "2026-12-23T14:30:00", warrantyDays: 90, warrantyTerms: "Motor",
    }));
    for (const label of ["Ruído", "1/2", "Capacete", "23/12/2026 14:30", "Garantia de 90 dias", "Motor", "Assinatura do cliente"]) {
      expect(content).toContain(label);
    }
  });

  it("shows the workshop identification", () => {
    const content = text(render(order, workshop));

    expect(content).toContain("Oficina Teste");
    expect(content).toContain("Rua das Motos, 100");
    expect(content).toContain("Telefone: (11) 1234-5678");
    expect(content).toContain("CNPJ: 00.000.000/0001-00");
  });

  it("uses the configured workshop by default and omits the data that is not filled", () => {
    const root = render(order);

    expect(root.querySelector("h1")?.textContent).toContain("SuaOficina");
    expect(text(root)).not.toContain("CNPJ");
    expect(text(root)).not.toContain("Telefone");
  });

  it("prints all available workshop settings", () => {
    const content = text(render(order, {
      name: "Oficina Demo", document: "52998224725", address: "Rua Teste",
      phone: "(11) 99999-9999", city: "São Paulo", state: "SP", email: "oficina@example.com",
    }));
    for (const field of ["Oficina Demo", "CPF: 529.982.247-25", "Rua Teste", "São Paulo / SP", "oficina@example.com"]) {
      expect(content).toContain(field);
    }
  });

  it("prints an alphanumeric CNPJ in the workshop header", () => {
    expect(text(render(order, { ...workshop, document: "12abc34501de35" }))).toContain("CNPJ: 12.ABC.345/01DE-35");
  });

  it("shows the order number, status and dates", () => {
    const content = text(render(order));

    expect(content).toContain("Ordem de Serviço #42");
    expect(content).toContain("Situação: Concluída");
    expect(content).toContain("Abertura: 10/05/2024 10:30");
    expect(content).toContain("Conclusão: 11/05/2024 16:45");
  });

  it("shows the quote and rejected statuses", () => {
    expect(text(render({ ...order, status: "QUOTE", completedAt: undefined }))).toContain("Situação: Orçamento");
    expect(text(render({ ...order, status: "REJECTED", completedAt: undefined }))).toContain("Situação: Recusada");
  });

  it("omits the completion date while the order is not completed", () => {
    const content = text(render({ ...order, status: "OPEN", completedAt: undefined }));

    expect(content).not.toContain("Conclusão");
  });

  it("shows the client and the vehicle", () => {
    const content = text(render(order));

    expect(content).toContain("Carlos Almeida");
    expect(content).toContain("ABC1D23 Honda CG 160");
    expect(content).toContain("Quilometragem de entrada: 15.000 km");
  });

  it("omits the mileage when it was not informed", () => {
    const content = text(render({ ...order, entryMileage: undefined }));

    expect(content).not.toContain("Quilometragem");
  });

  it("lists every item with type, quantity, unit price and total", () => {
    const rows = render(order).querySelectorAll("tbody tr");

    expect(rows.length).toBe(2);
    expect(text(rows[0] as HTMLElement)).toBe("Serviço Troca de óleo 1 R$\u00a080,00 R$\u00a080,00");
    expect(text(rows[1] as HTMLElement)).toBe("Peça Filtro de óleo 2 R$\u00a060,00 R$\u00a0120,00");
  });

  it("computes the item total when the API does not send it", () => {
    const content = text(
      render({
        ...order,
        items: [{ type: "PART", description: "Vela", quantity: 3, unitPrice: 15 }],
      }),
    );

    expect(content).toContain("R$\u00a045,00");
  });

  it("shows a placeholder when the order has no items", () => {
    const root = render({ ...order, items: [] });

    expect(text(root)).toContain("Nenhum item registrado");
  });

  it("shows subtotal, discount and total", () => {
    const content = text(render(order));

    expect(content).toContain("Subtotal R$\u00a0200,00");
    expect(content).toContain("Desconto -R$\u00a020,00");
    expect(content).toContain("Total R$\u00a0180,00");
  });

  it("omits the discount line when there is no discount", () => {
    const content = text(render({ ...order, discountAmount: 0 }));

    expect(content).not.toContain("Desconto");
  });

  it("omits internal notes when present", () => {
    expect(text(render(order))).not.toContain("Cliente aguardou no local");
    expect(text(render(order))).not.toContain("Observações");
  });

  it("omits the notes section when there are no notes", () => {
    expect(text(render({ ...order, notes: undefined }))).not.toContain("Observações");
  });

  it("does not mark an order that is not cancelled", () => {
    const root = render(order);

    expect(root.querySelector(".cancelled-stamp")).toBeNull();
    expect(root.querySelector(".print-document.cancelled")).toBeNull();
  });

  it("clearly marks a cancelled order", () => {
    const root = render({ ...order, status: "CANCELLED" });

    expect(root.querySelector(".cancelled-stamp")?.textContent?.trim()).toBe("Cancelada");
    expect(root.querySelector(".print-document.cancelled")).not.toBeNull();
    expect(text(root)).toContain("Situação: Cancelada");
  });

  it("is hidden on screen and visible only when printing", () => {
    const host = render(order).ownerDocument.defaultView!.getComputedStyle(fixture.nativeElement);

    expect(host.display).toBe("none");
  });
});
