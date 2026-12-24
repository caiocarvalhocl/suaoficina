import { TestBed } from "@angular/core/testing";
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  Router,
  RouterStateSnapshot,
} from "@angular/router";
import { MessageService } from "primeng/api";
import { UserRole } from "../services/auth.service";
import { provideSignedInAs } from "../auth/permission.testing";
import { permissionGuard } from "./permission.guard";
import { routes } from "../../app.routes";

describe("permissionGuard", () => {
  let router: jasmine.SpyObj<Router>;
  let messages: jasmine.SpyObj<MessageService>;

  const configure = (role: UserRole) => {
    router = jasmine.createSpyObj("Router", ["navigate"]);
    messages = jasmine.createSpyObj("MessageService", ["add"]);
    TestBed.configureTestingModule({
      providers: [
        provideSignedInAs(role),
        { provide: Router, useValue: router },
        { provide: MessageService, useValue: messages },
      ],
    });
  };

  const run = (guard: CanActivateFn) =>
    TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

  for (const role of ["ADMIN", "OPERADOR", "MECANICO"] as const) {
    it(`restricts the audit route for ${role}`, () => {
      configure(role);
      const audit = routes.find(route => route.children)?.children?.find(route => route.path === "audit");
      expect(run(audit?.canActivate?.[0] as CanActivateFn)).toBe(role === "ADMIN");
    });
  }

  it("lets through a role that has the permission", () => {
    configure("OPERADOR");
    expect(run(permissionGuard("editRegistry"))).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("blocks a mechanic, warns and goes back to the dashboard", () => {
    configure("MECANICO");
    expect(run(permissionGuard("editRegistry"))).toBeFalse();
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: "error", summary: "Acesso Negado" }),
    );
    expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
  });

  it("blocks direct receipt navigation for a mechanic", () => {
    configure("MECANICO");
    const receipt = routes.find((route) => route.path === "service-orders/:id/payments/:paymentId/receipt");
    expect(receipt?.canActivate?.length).toBe(2);
    expect(run(receipt?.canActivate?.[1] as CanActivateFn)).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(["/dashboard"]);
  });

  describe("route table", () => {
    const layout = routes.find((route) => route.children);
    const routeOf = (path: string): Route | undefined =>
      layout?.children?.find((route) => route.path === path);

    const writeRoutes: [string, Parameters<typeof permissionGuard>[0]][] = [
      ["clients", "viewClients"],
      ["clients/new", "viewClients"],
      ["clients/:id", "viewClients"],
      ["vehicles/new", "editRegistry"],
      ["vehicles/:id", "editRegistry"],
      ["categories/new", "editCatalog"],
      ["categories/:id", "editCatalog"],
      ["products/new", "editCatalog"],
      ["products/:id", "editCatalog"],
      ["service-orders/new", "manageOrders"],
    ];

    writeRoutes.forEach(([path, permission]) => {
      it(`blocks a mechanic from ${path} and keeps ${permission} users in`, () => {
        const guards = routeOf(path)?.canActivate ?? [];
        expect(guards.length).toBe(path.startsWith("clients/") ? 2 : 1);

        configure("MECANICO");
        expect(run(guards[0] as CanActivateFn)).toBeFalse();
        TestBed.resetTestingModule();

        configure("OPERADOR");
        expect(run(guards[0] as CanActivateFn)).toBeTrue();
        expect(run(permissionGuard(permission))).toBeTrue();
      });
    });

    [
      "vehicles",
      "vehicles/:id/history",
      "revisions",
      "categories",
      "products",
      "products/:id/stock",
      "service-orders",
      "service-orders/:id",
      "myprofile",
    ].forEach((path) => {
      it(`keeps ${path} open to a mechanic`, () => {
        expect(routeOf(path)).toBeDefined();
        expect(routeOf(path)?.canActivate).toBeUndefined();
      });
    });
    (["ADMIN", "OPERADOR", "MECANICO"] as const).forEach(role => {
      it(`allows ${role} to open productivity`, () => {
        configure(role);
        const guard = routeOf("reports/mechanics")?.canActivate?.[0] as CanActivateFn;
        expect(run(guard)).toBeTrue();
      });
    });
  });
});
