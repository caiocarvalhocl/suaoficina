import type { ServiceOrder } from "../services/service-order.service";
import { DemoHttpError } from "./demo-http-error";
import type { DemoUser } from "./demo-data";

const ACTIVE_STATUSES: readonly string[] = ["OPEN", "IN_PROGRESS", "WAITING_PARTS"];

export function assignDemoResponsibles(
  orders: ServiceOrder[],
  mechanics: readonly DemoUser[],
): void {
  if (mechanics.length === 0) return;
  orders.forEach((order, index) => {
    const turn = index % (mechanics.length + 1);
    const unassigned = !ACTIVE_STATUSES.includes(order.status ?? "") && turn === mechanics.length;
    order.responsibleId = unassigned ? null : mechanics[turn % mechanics.length].id ?? null;
  });
}

export function resolveResponsibleId(
  users: readonly DemoUser[],
  requested: number | null | undefined,
  current: number | null | undefined,
): number | null {
  if (requested == null) return null;
  if (current != null && current === requested) return current;
  const user = users.find((candidate) => candidate.id === requested);
  if (!user) {
    throw DemoHttpError.notFound(`Responsável não encontrado com id: ${requested}`);
  }
  if (user.role !== "MECANICO") {
    throw DemoHttpError.badRequest("O responsável deve ser um usuário com perfil de mecânico");
  }
  if (user.active === false) {
    throw DemoHttpError.badRequest("Não é possível indicar um mecânico inativo como responsável");
  }
  return requested;
}

export function listActiveMechanics(
  users: readonly DemoUser[],
): { id: number; name: string }[] {
  return users
    .filter((user) => user.role === "MECANICO" && user.active !== false)
    .map((user) => ({ id: user.id as number, name: user.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function responsibleNameOf(
  users: readonly DemoUser[],
  order: Pick<ServiceOrder, "responsibleId">,
): string | null {
  return users.find((user) => user.id === order.responsibleId)?.name ?? null;
}
