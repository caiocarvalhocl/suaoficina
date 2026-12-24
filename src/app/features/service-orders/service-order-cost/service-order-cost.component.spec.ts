import { ComponentFixture, TestBed } from "@angular/core/testing";
import { WritableSignal, signal } from "@angular/core";
import { provideNoopAnimations } from "@angular/platform-browser/animations";

import { ServiceOrderCostComponent } from "./service-order-cost.component";
import { ServiceOrder } from "../../../core/services/service-order.service";
import { AuthService, User } from "../../../core/services/auth.service";
import { providePtBrLocale } from "../../../core/config/locale";

const userWithRole = (role: User["role"]): User => ({
  id: 1,
  name: "Usuário",
  email: "usuario@suaoficina.example",
  role,
  canReversePayments: false,
  active: true,
});

const knownOrder = (): ServiceOrder => ({
  id: 3,
  clientId: 1,
  vehicleId: 1,
  status: "OPEN",
  totalAmount: 250,
  costAmount: 60,
  marginAmount: 190,
  unknownCostItems: 0,
  items: [
    {
      id: 1,
      type: "SERVICE",
      description: "Troca de óleo",
      quantity: 1,
      unitPrice: 50,
      unitCost: null,
      totalCost: null,
      costStatus: "NOT_APPLICABLE",
    },
    {
      id: 2,
      type: "PART",
      description: "Óleo Motul",
      quantity: 2,
      unitPrice: 100,
      unitCost: 30,
      totalCost: 60,
      costStatus: "KNOWN",
    },
  ],
});

const incompleteOrder = (): ServiceOrder => ({
  ...knownOrder(),
  costAmount: 60,
  marginAmount: 190,
  unknownCostItems: 1,
  items: [
    ...(knownOrder().items ?? []),
    {
      id: 3,
      type: "PART",
      description: "Lâmpada",
      quantity: 1,
      unitPrice: 20,
      unitCost: null,
      totalCost: null,
      costStatus: "UNKNOWN",
    },
  ],
});

const hiddenCostOrder = (): ServiceOrder => ({
  ...knownOrder(),
  costAmount: null,
  marginAmount: null,
  unknownCostItems: null,
  items: (knownOrder().items ?? []).map((item) => ({
    ...item,
    unitCost: null,
    totalCost: null,
    costStatus: null,
  })),
});

describe("ServiceOrderCostComponent", () => {
  let fixture: ComponentFixture<ServiceOrderCostComponent>;
  let currentUser: WritableSignal<User | null>;

  const render = (order: ServiceOrder): HTMLElement => {
    fixture.componentRef.setInput("order", order);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  const text = (root: HTMLElement, selector: string): string =>
    (root.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();

  beforeEach(async () => {
    currentUser = signal<User | null>(userWithRole("ADMIN"));
    await TestBed.configureTestingModule({
      imports: [ServiceOrderCostComponent],
      providers: [
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ServiceOrderCostComponent);
  });

  it("shows the cost of each item to an admin", () => {
    const rows = render(knownOrder()).querySelectorAll("tbody tr");

    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain("Troca de óleo");
    expect(rows[0].textContent).toContain("Não se aplica");
    expect(rows[1].textContent).toContain("Óleo Motul");
    expect(rows[1].textContent).toContain("30,00");
    expect(rows[1].textContent).toContain("60,00");
    expect(rows[1].textContent).toContain("Conhecido");
  });

  it("shows the order total, the cost and the margin to an admin", () => {
    const root = render(knownOrder());

    expect(text(root, ".cost-total")).toContain("250,00");
    expect(text(root, ".cost-amount")).toContain("60,00");
    expect(text(root, ".cost-margin")).toContain("190,00");
  });

  it("does not warn when every cost is known", () => {
    expect(render(knownOrder()).querySelector(".cost-warning")).toBeNull();
  });

  it("warns when an item has no known cost", () => {
    const root = render(incompleteOrder());

    expect(text(root, ".cost-warning")).toContain("1 item sem custo conhecido");
    expect(text(root, ".cost-warning")).toContain("incompletos");
    expect(root.querySelectorAll("tbody tr")[2].textContent).toContain("Sem custo");
  });

  it("uses the plural when several items have no known cost", () => {
    const order = { ...incompleteOrder(), unknownCostItems: 2 };

    expect(text(render(order), ".cost-warning")).toContain("2 itens sem custo conhecido");
  });

  it("warns from the item status when the order does not report the count", () => {
    const order = { ...incompleteOrder(), unknownCostItems: null };

    expect(text(render(order), ".cost-warning")).toContain("1 item sem custo conhecido");
  });

  it("warns from the reported count even if the items do not carry a status", () => {
    const order = { ...knownOrder(), unknownCostItems: 3 };

    expect(text(render(order), ".cost-warning")).toContain("3 itens sem custo conhecido");
  });

  it("shows an empty message for an order without items", () => {
    const root = render({ ...knownOrder(), items: [] });

    expect(text(root, "tbody")).toContain("Nenhum item adicionado");
  });

  it("shows a dash for an item that carries no cost status", () => {
    const root = render({
      ...knownOrder(),
      items: [{ type: "PART", description: "Peça", quantity: 1, unitPrice: 5 }],
    });

    const cells = root.querySelectorAll("tbody td");
    expect(cells[2].textContent?.trim()).toBe("—");
    expect(cells[3].textContent?.trim()).toBe("—");
    expect(cells[4].textContent?.trim()).toBe("—");
  });

  for (const role of ["OPERADOR", "MECANICO"] as const) {
    it(`renders nothing for ${role}, even if the data were present`, () => {
      currentUser.set(userWithRole(role));
      const root = render(incompleteOrder());

      expect(root.querySelector("section")).toBeNull();
      expect(root.textContent?.trim()).toBe("");
    });

    it(`renders nothing for ${role} when the API hides the cost`, () => {
      currentUser.set(userWithRole(role));

      expect(render(hiddenCostOrder()).textContent?.trim()).toBe("");
    });
  }

  it("renders nothing when nobody is logged in", () => {
    currentUser.set(null);

    expect(render(knownOrder()).textContent?.trim()).toBe("");
  });

  it("appears when the user becomes an admin", () => {
    currentUser.set(userWithRole("OPERADOR"));
    render(knownOrder());
    currentUser.set(userWithRole("ADMIN"));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector("section")).not.toBeNull();
  });
});
