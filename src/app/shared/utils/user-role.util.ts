import type { UserRole } from "@core/services/auth.service";
import { Severity } from "@shared/types/Severity";

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrador",
  OPERADOR: "Operador",
  MECANICO: "Mecânico",
};

export const USER_ROLE_SEVERITIES: Record<UserRole, Severity> = {
  ADMIN: "danger",
  OPERADOR: "info",
  MECANICO: "warning",
};

export const USER_ROLE_OPTIONS: { label: string; value: UserRole }[] = (
  Object.keys(USER_ROLE_LABELS) as UserRole[]
).map((value) => ({ label: USER_ROLE_LABELS[value], value }));

export const roleLabel = (role: string): string =>
  USER_ROLE_LABELS[role as UserRole] ?? role;

export const roleSeverity = (role: string): Severity =>
  USER_ROLE_SEVERITIES[role as UserRole] ?? "info";
