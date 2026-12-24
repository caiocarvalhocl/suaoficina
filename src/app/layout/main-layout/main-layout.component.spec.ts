import { Component, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { MainLayoutComponent } from "./main-layout.component";
import { AuthService, User, UserRole } from "../../core/services/auth.service";
import { demoUser } from "../../core/auth/permission.testing";

@Component({ standalone: true, template: "" })
class TestPageComponent {}

describe("MainLayoutComponent", () => {
  const storageKey = "suaoficina.nav.groups";
  const currentUser = signal<User | null>(null);
  const logout = jasmine.createSpy("logout");
  let fixture: ComponentFixture<MainLayoutComponent>;
  let component: MainLayoutComponent;
  let root: HTMLElement;
  let router: Router;

  beforeEach(async () => {
    localStorage.removeItem(storageKey);
    currentUser.set(demoUser("ADMIN"));
    logout.calls.reset();

    await TestBed.configureTestingModule({
      imports: [MainLayoutComponent],
      providers: [
        provideRouter([{ path: "**", component: TestPageComponent }]),
        { provide: AuthService, useValue: { currentUser, logout } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.removeItem(storageKey);
  });

  function render(role: UserRole = "ADMIN"): void {
    currentUser.set(demoUser(role));
    fixture = TestBed.createComponent(MainLayoutComponent);
    component = fixture.componentInstance;
    root = fixture.nativeElement;
    fixture.detectChanges();
    component.isMobile = false;
    fixture.detectChanges();
  }

  function groupButton(id: string): HTMLButtonElement {
    return root.querySelector<HTMLButtonElement>(`[aria-controls="nav-group-${id}"]`)!;
  }

  function expanded(id: string): string | null {
    return groupButton(id).getAttribute("aria-expanded");
  }

  function links(): string[] {
    return Array.from(root.querySelectorAll<HTMLAnchorElement>(".sidebar-nav .nav-item"))
      .map(link => link.getAttribute("href") ?? "");
  }

  function groups(): string[] {
    return Array.from(root.querySelectorAll<HTMLButtonElement>(".nav-group-toggle"))
      .map(button => button.getAttribute("aria-controls") ?? "");
  }

  it("shows all groups and routes for admins", () => {
    render();
    expect(component).toBeTruthy();
    expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Menu principal");
    expect(groups()).toEqual([
      "nav-group-service", "nav-group-registry", "nav-group-reports",
      "nav-group-financial", "nav-group-fiscal", "nav-group-administration",
    ]);
    expect(links()).toEqual([
      "/dashboard", "/agenda", "/service-orders", "/revisions", "/sales", "/clients", "/vehicles", "/categories",
      "/products", "/suppliers", "/service-catalog", "/reports/revenue", "/reports/mechanics",
      "/payables", "/reports/receipts", "/reports/delinquency", "/reports/daily-cash", "/fiscal/documents",
      "/settings/fiscal", "/users", "/settings/workshop", "/audit",
    ]);
    expect(expanded("registry")).toBe("false");
    expect(expanded("service")).toBe("false");
  });

  it("hides restricted areas for operators and keeps the single-child reports group", () => {
    render("OPERADOR");
    expect(groups()).toEqual(["nav-group-service", "nav-group-registry", "nav-group-reports", "nav-group-financial"]);
    expect(links()).toEqual([
      "/dashboard", "/agenda", "/service-orders", "/revisions", "/sales", "/clients", "/vehicles", "/categories",
      "/products", "/suppliers", "/service-catalog", "/reports/mechanics", "/reports/daily-cash",
    ]);
    expect(root.querySelectorAll("#nav-group-financial .nav-item").length).toBe(1);
    expect(root.querySelectorAll("#nav-group-reports .nav-item").length).toBe(1);
  });

  it("shows only permitted routes for mechanics", () => {
    render("MECANICO");
    expect(groups()).toEqual(["nav-group-service", "nav-group-registry", "nav-group-reports"]);
    expect(links()).toEqual([
      "/dashboard", "/agenda", "/service-orders", "/revisions", "/vehicles", "/categories",
      "/products", "/reports/mechanics",
    ]);
  });

  it("opens the active group on initialization and after navigation", async () => {
    await router.navigateByUrl("/clients/42?tab=details");
    render();
    expect(expanded("registry")).toBe("true");
    expect(expanded("service")).toBe("false");

    await router.navigateByUrl("/service-orders/12");
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(expanded("service")).toBe("true");
    expect(expanded("registry")).toBe("true");
    expect(root.querySelector('#nav-group-service a[href="/service-orders"]')?.classList.contains("active")).toBeTrue();
  });

  it("toggles groups independently and updates their accessibility state", () => {
    render();
    groupButton("registry").click();
    groupButton("reports").click();
    fixture.detectChanges();

    expect(expanded("registry")).toBe("true");
    expect(expanded("reports")).toBe("true");
    expect(root.querySelector("#nav-group-registry")?.parentElement?.hasAttribute("inert")).toBeFalse();

    groupButton("registry").click();
    fixture.detectChanges();
    expect(expanded("registry")).toBe("false");
    expect(expanded("reports")).toBe("true");
    expect(root.querySelector("#nav-group-registry")?.parentElement?.hasAttribute("inert")).toBeTrue();
    expect(localStorage.getItem(storageKey)).toBe('["reports"]');
  });

  it("restores saved groups alongside the active group", async () => {
    localStorage.setItem(storageKey, '["reports","unknown"]');
    await router.navigateByUrl("/clients");
    render();
    expect(expanded("reports")).toBe("true");
    expect(expanded("registry")).toBe("true");
    expect(expanded("service")).toBe("false");

    groupButton("reports").click();
    fixture.detectChanges();
    fixture.destroy();
    render();
    expect(expanded("reports")).toBe("false");
    expect(expanded("registry")).toBe("true");
  });

  for (const invalid of ["invalid json", "null", "{}", '["unknown",42]']) {
    it(`tolerates invalid stored groups: ${invalid}`, async () => {
      localStorage.setItem(storageKey, invalid);
      await router.navigateByUrl("/revisions");
      render();
      expect(expanded("service")).toBe("true");
      expect(expanded("registry")).toBe("false");
    });
  }

  it("shows a flat icon-only menu on collapsed desktop", () => {
    render();
    component.toggleSidebar();
    fixture.detectChanges();
    expect(groups()).toEqual([]);
    expect(root.querySelectorAll(".sidebar-nav .nav-label").length).toBe(0);
    expect(root.querySelectorAll(".sidebar-nav > ul > li > .nav-item").length).toBe(22);
    expect(root.querySelectorAll(".sidebar-nav .nav-divider").length).toBe(6);
    expect(root.querySelector('.nav-item[href="/clients"]')?.getAttribute("aria-label")).toBe("Clientes");
  });

  it("keeps groups available on mobile and closes only when a link is clicked", async () => {
    render();
    component.collapsed = true;
    component.isMobile = true;
    component.toggleSidebar();
    fixture.detectChanges();
    expect(component.mobileOpen).toBeTrue();

    groupButton("registry").click();
    fixture.detectChanges();
    expect(expanded("registry")).toBe("true");
    expect(component.mobileOpen).toBeTrue();

    root.querySelector<HTMLAnchorElement>('a.nav-item[href="/clients"]')!.click();
    fixture.detectChanges();
    expect(component.mobileOpen).toBeFalse();
    await fixture.whenStable();
  });

  it("keeps the profile and logout entries in the user menu", () => {
    render();
    expect(component.userMenuItems.find(item => item.routerLink === "/myprofile")).toBeDefined();
    component.userMenuItems.find(item => item.label === "Sair")?.command?.({});
    expect(logout).toHaveBeenCalled();
  });
});
