import { AuditEvent } from "../services/audit.service";
import { DemoUser } from "./demo-data";
import { DemoRequest } from "./demo-backend";

const SEED_EVENTS = ["LOGIN_SUCCESS", "PAYMENT_REGISTERED", "USER_CREATED", "USER_STATUS_CHANGED", "PAYMENT_REVERSED", "WORKSHOP_UPDATED", "CANCELLATION_APPROVED", "LOGIN_FAILURE"];

export class DemoAudit {
  private events: AuditEvent[] = [];

  constructor() {
    this.reset();
  }

  reset(): void {
    this.events = Array.from({ length: 40 }, (_, index) => ({
      id: index + 1,
      occurredAt: new Date(Date.now() - (index + 1) * 3600000).toISOString(),
      event: SEED_EVENTS[index % SEED_EVENTS.length],
      actorId: index % 8 === 7 ? null : 1,
      actorName: index % 8 === 7 ? null : "Administrador Demo",
      ip: "192.0.2.10",
      details: this.seedDetails(SEED_EVENTS[index % SEED_EVENTS.length], index),
    }));
  }

  record(event: string, user: DemoUser | null, details: object = {}): void {
    this.events.push({ id: this.events.length + 1, occurredAt: new Date().toISOString(), event,
      actorId: user?.id ?? null, actorName: user?.name ?? null, ip: "192.0.2.10", details: this.formatDetails(details) });
  }

  private seedDetails(event: string, index: number): string {
    if (event.startsWith("PAYMENT_")) return this.formatDetails({ orderId: 1550 + (index % 6), paymentId: 10 + index });
    if (event.startsWith("USER_")) return this.formatDetails({ userId: 2 + (index % 3) });
    if (event === "CANCELLATION_APPROVED") return this.formatDetails({ orderId: 1550 + (index % 6) });
    return "";
  }

  private formatDetails(details: object): string {
    return Object.entries(details).map(([key, value]) => `${key}=${value}`).join(" ");
  }

  types(): string[] {
    return [...new Set(this.events.map(event => event.event))].sort();
  }

  list(params: DemoRequest["params"]): AuditEvent[] {
    const { event, actorId, from, to, sort } = params;
    return this.events.filter(entry => (!event || entry.event === event) &&
      (!actorId || String(entry.actorId) === actorId) &&
      (!from || entry.occurredAt.slice(0, 10) >= from) &&
      (!to || entry.occurredAt.slice(0, 10) <= to))
      .sort((a, b) => (sort === "occurredAt,asc" ? 1 : -1) * a.occurredAt.localeCompare(b.occurredAt));
  }
}
