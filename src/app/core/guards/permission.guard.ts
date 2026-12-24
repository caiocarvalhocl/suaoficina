import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { MessageService } from "primeng/api";
import { PermissionKey } from "../auth/permissions";
import { PermissionService } from "../auth/permission.service";

export const permissionGuard =
  (permission: PermissionKey): CanActivateFn =>
  () => {
    const permissions = inject(PermissionService);
    const router = inject(Router);
    const messageService = inject(MessageService);

    if (permissions.can()[permission]) {
      return true;
    }

    messageService.add({
      severity: "error",
      summary: "Acesso Negado",
      detail: "Você não tem permissão para acessar este módulo.",
    });
    router.navigate(["/dashboard"]);
    return false;
  };
