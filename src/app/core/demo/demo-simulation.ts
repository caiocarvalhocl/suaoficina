import { demoCpf } from "./demo-document";
import type { Client } from "../services/client.service";
import type { Vehicle } from "../services/vehicle.service";
import type { Product, StockMovement } from "../services/product.service";
import type {
  ServiceOrder,
  ServiceOrderItem,
  ServiceOrderStatus,
} from "../services/service-order.service";
import type { User } from "../services/user.service";

export const SIMULATED_DAYS = 730;

const DAY = 86_400_000;
const HOUR = 3_600_000;
const TOTAL_CLIENTS = 180;
const TOTAL_VEHICLES = 240;

const FIRST_NAMES = [
  "Ana", "Bruno", "Camila", "Diego", "Eduarda", "Felipe", "Gabriela", "Henrique",
  "Isabela", "Jorge", "Larissa", "Marcelo", "Natália", "Otávio", "Paula",
  "Rafael", "Sabrina", "Thiago", "Vanessa", "William",
];

const LAST_NAMES = [
  "Silva", "Santos", "Oliveira", "Costa", "Ferreira", "Ribeiro", "Carvalho",
  "Araújo", "Melo",
];

const CITIES: [string, string][] = [
  ["São Paulo", "SP"], ["Osasco", "SP"], ["Guarulhos", "SP"],
  ["Campinas", "SP"], ["Santo André", "SP"], ["Barueri", "SP"],
];

const MODELS: [string, string][] = [
  ["Honda", "CG 160"], ["Honda", "Biz 125"], ["Honda", "NXR 160 Bros"],
  ["Honda", "CB 300F"], ["Honda", "PCX 160"], ["Yamaha", "Factor 150"],
  ["Yamaha", "Fazer 250"], ["Yamaha", "XTZ 150"], ["Suzuki", "Yes 125"],
  ["Kawasaki", "Ninja 400"],
];

const COLORS = ["Preta", "Vermelha", "Azul", "Prata", "Branca", "Cinza"];

interface Job {
  service: string;
  price: number;
  parts: [number, number][];
}

const JOBS: Job[] = [
  { service: "Troca de óleo", price: 40, parts: [[1, 1]] },
  { service: "Troca de óleo", price: 40, parts: [[2, 1]] },
  { service: "Revisão geral", price: 180, parts: [[1, 1], [10, 1]] },
  { service: "Troca de pastilhas", price: 80, parts: [[4, 1]] },
  { service: "Troca de fluido de freio", price: 60, parts: [[6, 1]] },
  { service: "Troca de kit relação", price: 120, parts: [[7, 1]] },
  { service: "Instalação de corrente", price: 70, parts: [[8, 1], [3, 1]] },
  { service: "Troca de bateria", price: 30, parts: [[9, 1]] },
  { service: "Troca de vela", price: 35, parts: [[10, 1]] },
  { service: "Troca de lâmpada", price: 20, parts: [[11, 1]] },
  { service: "Troca de filtro de ar", price: 30, parts: [[12, 1]] },
  { service: "Troca de cabo do acelerador", price: 45, parts: [[13, 1]] },
  { service: "Troca de pneu traseiro", price: 50, parts: [[14, 1]] },
  { service: "Regulagem de válvulas", price: 220, parts: [] },
  { service: "Diagnóstico elétrico", price: 90, parts: [] },
];

interface Context {
  clients: Client[];
  vehicles: Vehicle[];
  products: Product[];
  users: User[];
}

export interface Simulation {
  orders: ServiceOrder[];
  movements: StockMovement[];
  itemUnitCosts: Map<number, number>;
}

function randomGenerator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const money = (value: number): number => Math.round(value * 100) / 100;

const isLowStock = (product: Product): boolean =>
  product.active !== false && product.stockQuantity <= (product.minimumStock ?? 0);

const stockCoverage = (product: Product): number =>
  product.stockQuantity / Math.max(product.minimumStock ?? 0, 1);

export function simulateHistory({
  clients,
  vehicles,
  products,
  users,
}: Context): Simulation {
  const random = randomGenerator(20240101);
  const between = (min: number, max: number): number =>
    min + Math.floor(random() * (max - min + 1));
  const pick = <T>(list: readonly T[]): T => list[between(0, list.length - 1)];

  const now = Date.now();
  const today = new Date(now).setHours(0, 0, 0, 0);
  const at = (day: number, hour: number): number =>
    Math.min(today - (SIMULATED_DAYS - day) * DAY + hour * HOUR, now);
  const iso = (time: number): string => new Date(time).toISOString();

  const joinDay = (index: number, total: number): number =>
    index < total * 0.3
      ? 0
      : Math.floor(((index - total * 0.3) / (total * 0.7)) * (SIMULATED_DAYS - 20));

  const baseClients = clients.length;
  for (let id = baseClients + 1; id <= TOTAL_CLIENTS; id++) {
    const n = id - baseClients - 1;
    const [city, state] = pick(CITIES);
    const name = `${FIRST_NAMES[n % FIRST_NAMES.length]} ${LAST_NAMES[n % LAST_NAMES.length]}`;
    clients.push({
      id,
      name,
      email: `cliente${id}@example.com`,
      phone: `(11) 9${between(1000, 9999)}-${between(1000, 9999)}`,
      city,
      state,
      documentNumber: demoCpf(id),
      active: random() > 0.04,
      createdAt: iso(at(joinDay(n, TOTAL_CLIENTS - baseClients), 9)),
    });
  }

  const vehicleDay = new Map<number, number>();
  vehicles.forEach((v) => vehicleDay.set(v.id as number, 0));
  const baseVehicles = vehicles.length;
  const newClients = TOTAL_CLIENTS - baseClients;
  for (let id = baseVehicles + 1; id <= TOTAL_VEHICLES; id++) {
    const n = id - baseVehicles - 1;
    const ownerIndex = n < newClients ? n : between(0, newClients - 1);
    const owner = clients[baseClients + ownerIndex];
    const [brand, model] = pick(MODELS);
    const day = joinDay(ownerIndex, newClients);
    const letter = (offset: number) => String.fromCharCode(65 + (offset % 26));
    vehicleDay.set(id, day);
    vehicles.push({
      id,
      clientId: owner.id as number,
      clientName: owner.name,
      licensePlate: `S${letter(Math.floor(id / 26))}${letter(id)}${id % 10}${letter(id * 7)}${String(id % 100).padStart(2, "0")}`,
      brand,
      model,
      year: String(between(2016, 2024)),
      color: pick(COLORS),
      currentMileage: between(500, 30000),
      active: true,
      createdAt: iso(at(day, 9)),
    });
  }
  const mileage = new Map(
    vehicles.map((v) => [v.id as number, v.currentMileage ?? 0]),
  );
  const lastVisit = new Map(vehicleDay);

  const orders: ServiceOrder[] = [];
  const movements: StockMovement[] = [];
  const itemUnitCosts = new Map<number, number>();
  const arrivals = new Map<number, number>();
  let itemId = 0;

  const move = (
    product: Product,
    type: StockMovement["type"],
    quantity: number,
    time: number,
    reason: string,
    user: User,
  ): void => {
    const previous = product.stockQuantity;
    const next =
      type === "IN" ? previous + quantity
      : type === "OUT" ? previous - quantity
      : quantity;
    product.stockQuantity = next;
    movements.push({
      id: movements.length + 1,
      productId: product.id as number,
      productName: product.name,
      type,
      quantity,
      previousQuantity: previous,
      newQuantity: next,
      reason,
      userId: user.id,
      userName: user.name,
      createdAt: iso(time),
    });
  };

  const restockSize = (product: Product): number =>
    Math.max(product.minimumStock ?? 0, 3) * 3;

  products.forEach((p) => {
    p.stockQuantity = 0;
    p.createdAt = iso(at(0, 7));
    move(p, "IN", restockSize(p), at(0, 7), "Estoque inicial", users[0]);
  });

  for (let day = 0; day <= SIMULATED_DAYS; day++) {
    products.forEach((p) => {
      if (arrivals.get(p.id as number) === day) {
        arrivals.delete(p.id as number);
        move(p, "IN", restockSize(p), at(day, 7), "Compra de fornecedor", users[0]);
      }
    });

    if (day % 30 === 15) {
      const counted = pick(products);
      if (counted.stockQuantity > 0) {
        move(counted, "ADJUSTMENT", counted.stockQuantity - 1, at(day, 7.5), "Inventário", users[0]);
      }
    }

    if (new Date(at(day, 12)).getDay() === 0) continue;

    const available = vehicles.filter((v) => (vehicleDay.get(v.id as number) as number) <= day);
    const volume = 1 + Math.round((day / SIMULATED_DAYS) * 2) + between(0, 1);

    for (let n = 0; n < volume; n++) {
      const vehicle = pick(available);
      const vehicleId = vehicle.id as number;
      const user = pick(users);
      const opened = at(day, 8 + (n * 9) / volume);
      const age = SIMULATED_DAYS - day;
      const id = orders.length + 1;

      let status: ServiceOrderStatus = random() < 0.06 ? "CANCELLED" : "COMPLETED";
      if (age <= 7 && random() < (age <= 1 ? 0.9 : 0.35)) {
        status = pick(["OPEN", "IN_PROGRESS", "IN_PROGRESS", "WAITING_PARTS"] as const);
      }

      const chosen = [pick(JOBS)];
      if (random() < 0.25) {
        const extra = pick(JOBS);
        if (extra.service !== chosen[0].service) chosen.push(extra);
      }

      const items: ServiceOrderItem[] = [];
      const used: [Product, number][] = [];
      for (const job of chosen) {
        items.push({
          id: ++itemId,
          type: "SERVICE",
          description: job.service,
          quantity: 1,
          unitPrice: job.price,
          totalPrice: job.price,
        });
        for (const [productId, quantity] of job.parts) {
          const product = products.find((p) => p.id === productId);
          if (!product) continue;
          if (product.stockQuantity < quantity) {
            move(product, "IN", restockSize(product), opened, "Compra emergencial", users[0]);
          }
          move(product, "OUT", quantity, opened, `Saída automática - OS #${id}`, user);
          used.push([product, quantity]);
          const partItemId = ++itemId;
          if (product.costPrice != null) itemUnitCosts.set(partItemId, product.costPrice);
          items.push({
            id: partItemId,
            type: "PART",
            description: product.name,
            quantity,
            unitPrice: product.salePrice,
            totalPrice: money(product.salePrice * quantity),
            productId,
          });
          if (product.stockQuantity <= (product.minimumStock ?? 0) && !arrivals.has(productId)) {
            arrivals.set(productId, day + between(3, 12));
          }
        }
      }

      const finished = Math.min(opened + between(1, 30) * HOUR, now);
      if (status === "CANCELLED") {
        for (const [product, quantity] of used) {
          move(product, "IN", quantity, opened, `Estorno - OS #${id} cancelada`, user);
        }
      }

      const ridden = (day - (lastVisit.get(vehicleId) as number)) * between(15, 45);
      const entryMileage = (mileage.get(vehicleId) as number) + ridden;
      mileage.set(vehicleId, entryMileage);
      lastVisit.set(vehicleId, day);
      if (status === "COMPLETED") vehicle.currentMileage = entryMileage;

      const sum = (type: ServiceOrderItem["type"]): number =>
        money(items.filter((i) => i.type === type).reduce((s, i) => s + (i.totalPrice ?? 0), 0));
      const servicesAmount = sum("SERVICE");
      const partsAmount = sum("PART");
      const discountAmount =
        random() < 0.08 ? Math.round((servicesAmount + partsAmount) * 0.05) : 0;
      const client = clients.find((c) => c.id === vehicle.clientId) as Client;

      orders.push({
        id,
        clientId: client.id as number,
        clientName: client.name,
        vehicleId,
        vehiclePlate: vehicle.licensePlate,
        vehicleModel: `${vehicle.brand} ${vehicle.model}`,
        userId: user.id,
        userName: user.name,
        status,
        entryMileage,
        servicesAmount,
        partsAmount,
        discountAmount,
        totalAmount: money(servicesAmount + partsAmount - discountAmount),
        createdAt: iso(opened),
        completedAt: status === "COMPLETED" ? iso(finished) : undefined,
        items,
      });
    }
  }

  if (!products.some(isLowStock)) {
    const [lowest] = products
      .filter((p) => p.active !== false)
      .sort((a, b) => stockCoverage(a) - stockCoverage(b));
    move(
      lowest,
      "ADJUSTMENT",
      Math.max((lowest.minimumStock ?? 0) - 1, 0),
      now,
      "Inventário",
      users[0],
    );
  }

  products.forEach((p) => {
    p.lowStock = p.stockQuantity <= (p.minimumStock ?? 0);
  });

  return { orders, movements, itemUnitCosts };
}
