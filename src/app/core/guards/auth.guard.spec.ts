import { TestBed } from "@angular/core/testing";
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from "@angular/router";
import { AuthService } from "../services/auth.service";
import { authGuard, publicAuthGuard } from "./auth.guard";

describe("authGuard", () => {
  it("redirects a session requiring a password change and permits the change route", () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { isAuthenticated: () => true, mustChangePassword: () => true } }],
    });
    const router = TestBed.inject(Router);
    const guard = (url: string) => TestBed.runInInjectionContext(() => authGuard(new ActivatedRouteSnapshot(), { url } as RouterStateSnapshot));
    expect(guard("/dashboard")).toEqual(router.createUrlTree(["/change-password"]));
    expect(guard("/change-password")).toBeTrue();
    expect(TestBed.runInInjectionContext(() => publicAuthGuard(new ActivatedRouteSnapshot(), { url: "/login" } as RouterStateSnapshot))).toEqual(router.createUrlTree(["/change-password"]));
  });
});
