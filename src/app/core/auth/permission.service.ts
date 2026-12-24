import { Injectable, computed, inject } from "@angular/core";
import { AuthService } from "../services/auth.service";
import { Permissions, permissionsFor } from "./permissions";

export interface OrderResponsible {
  responsibleId?: number | null;
}

@Injectable({ providedIn: "root" })
export class PermissionService {
  private readonly authService = inject(AuthService);

  readonly role = computed(() => this.authService.currentUser()?.role ?? null);
  readonly can = computed<Permissions>(() => permissionsFor(this.role(), this.authService.currentUser()?.canReversePayments === true));

  isResponsibleFor(order: OrderResponsible): boolean {
    const user = this.authService.currentUser();
    return (
      !!user &&
      order.responsibleId !== null &&
      order.responsibleId !== undefined &&
      order.responsibleId === user.id
    );
  }

  canChangeOrder(order: OrderResponsible): boolean {
    return this.can().changeAnyOrder || this.isResponsibleFor(order);
  }
}
