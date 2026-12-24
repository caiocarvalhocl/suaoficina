import { inject } from "@angular/core";
import { Router, CanActivateFn } from "@angular/router";
import { AuthService } from "../services/auth.service";

export const authGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) {
    return authService.mustChangePassword() && state.url.split("?")[0] !== "/change-password"
      ? router.createUrlTree(["/change-password"]) : true;
  }

  router.navigate(["/login"]);
  return false;
};

export const publicAuthGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.mustChangePassword() ? inject(Router).createUrlTree(["/change-password"]) : true;
};
