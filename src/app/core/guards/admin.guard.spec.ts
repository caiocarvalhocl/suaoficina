import { TestBed } from "@angular/core/testing";
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
} from "@angular/router";
import { signal } from "@angular/core";
import { MessageService } from "primeng/api";
import { adminGuard } from "./admin.guard";
import { AuthService } from "../services/auth.service";
import { routes } from "../../app.routes";

describe("adminGuard", () => {
  const currentUser = signal<{ role: string } | null>(null);
  let router: jasmine.SpyObj<Router>;
  let messages: jasmine.SpyObj<MessageService>;

  const runGuard = () =>
    TestBed.runInInjectionContext(() =>
      adminGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

  beforeEach(() => {
    router = jasmine.createSpyObj("Router", ["navigate"]);
    messages = jasmine.createSpyObj("MessageService", ["add"]);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser } },
        { provide: Router, useValue: router },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  it("lets an admin through", () => {
    currentUser.set({ role: "ADMIN" });
    expect(runGuard()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("blocks an operator, warns and goes back to the dashboard", () => {
    currentUser.set({ role: "OPERADOR" });
    expect(runGuard()).toBeFalse();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: "error", summary: "Acesso Negado" }),
    );
    expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
  });

  it("blocks when nobody is logged in", () => {
    currentUser.set(null);
    expect(runGuard()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
  });

  it("protects the revenue report route", () => {
    const layout = routes.find((route) => route.children);
    const revenue = layout?.children?.find(
      (route) => route.path === "reports/revenue",
    );
    expect(revenue?.canActivate).toEqual([adminGuard]);
  });

  it("protects the workshop settings route and blocks mechanics", () => {
    const workshop = routes.find((route) => route.children)?.children?.find(
      (route) => route.path === "settings/workshop",
    );
    expect(workshop?.canActivate).toEqual([adminGuard]);
    currentUser.set({ role: "MECANICO" });
    expect(runGuard()).toBeFalse();
  });
});
