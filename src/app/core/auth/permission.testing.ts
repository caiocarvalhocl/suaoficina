import { WritableSignal, signal } from "@angular/core";
import { AuthService, User, UserRole } from "../services/auth.service";

export function demoUser(role: UserRole, id = 1): User {
  return {
    id,
    name: `Usuário ${role}`,
    email: `${role.toLowerCase()}@suaoficina.example`,
    role,
    canReversePayments: false,
    active: true,
  };
}

export function provideSignedInAs(role: UserRole, id = 1) {
  const currentUser: WritableSignal<User | null> = signal(demoUser(role, id));
  return { provide: AuthService, useValue: { currentUser } };
}
