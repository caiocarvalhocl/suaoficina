import { ExportService } from "@core/services/export.service";
import { AuthService } from "@core/services/auth.service";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of, throwError } from "rxjs";

import { UserListComponent } from "./user-list.component";
import { User, UserQuery, UserService } from "../../../core/services/user.service";
import { providePtBrLocale } from "../../../core/config/locale";
import { Page } from "@shared/types/Page";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("UserListComponent", () => {
  let harness: RouterTestingHarness;
  let component: UserListComponent;
  let router: Router;
  let userService: jasmine.SpyObj<UserService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;

  const users: User[] = [
    {
      id: 1,
      name: "Admin",
      email: "a@a.com",
      role: "ADMIN",
      canReversePayments: false,
      active: true,
      createdAt: "2026-12-01T10:00:00",
    },
    {
      id: 2,
      name: "Marcos",
      email: "m@a.com",
      role: "MECANICO",
      canReversePayments: false,
      active: false,
      createdAt: "2026-12-05T16:30:00",
    },
  ];

  const pageOf = (content: User[], totalElements = content.length): Page<User> => ({
    content,
    totalElements,
    totalPages: Math.max(Math.ceil(totalElements / 20), 1),
    size: 20,
    number: 0,
  });

  const lastQuery = (): UserQuery => userService.findAll.calls.mostRecent().args[0] as UserQuery;
  const view = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await flush();
    harness.detectChanges();
  };

  const open = async (url = "/users"): Promise<void> => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, UserListComponent);
    await settle();
  };

  it("allows resetting only another user with enabled two-factor authentication", async () => {
    await open();
    expect(component.canResetTwoFactor({ ...users[0], twoFactorEnabled: true })).toBeFalse();
    expect(component.canResetTwoFactor(users[1])).toBeFalse();
    expect(component.canResetTwoFactor({ ...users[1], twoFactorEnabled: true })).toBeTrue();
  });

  it("escapes the name in the reset confirmation and refreshes on success", async () => {
    await open();
    userService.resetTwoFactor.and.returnValue(of(undefined));
    component.confirmResetTwoFactor({ ...users[1], name: "<Marcos>", twoFactorEnabled: true });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.message).toContain("&lt;Marcos&gt;");
    confirmation.accept?.();
    expect(userService.resetTwoFactor).toHaveBeenCalledWith(2);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
  });

  it("disables temporary password resend for the logged admin and inactive users", async () => {
    await open();
    expect(component.canResend(users[0])).toBeFalse();
    expect(component.canResend(users[1])).toBeFalse();
    expect(component.canResend({ ...users[1], active: true })).toBeTrue();
  });

  it("projects the resend button into the existing row actions", async () => {
    const activeUser = { ...users[1], active: true };
    userService.findAll.and.returnValue(of(pageOf([users[0], activeUser])));
    await open();

    const actions = view().querySelectorAll("app-table-actions .actions-container");
    const adminButton = actions[0].querySelector<HTMLButtonElement>("button.resend");
    const resendButton = actions[1].querySelector<HTMLButtonElement>("button.resend");
    expect(adminButton?.disabled).toBeTrue();
    expect(resendButton?.disabled).toBeFalse();
    expect(resendButton?.matches(".p-button-text.p-button-sm.action-btn.btn-secondary")).toBeTrue();
    expect(resendButton?.querySelector(".pi-envelope")).not.toBeNull();
    const label = resendButton!.querySelector<HTMLElement>(".resend-label")!;
    expect(label.textContent?.trim()).toBe("Reenviar senha temporária");
    const mobile = window.matchMedia("(max-width: 600px)").matches;
    if (mobile) {
      expect(getComputedStyle(label).display).not.toBe("none");
      expect(getComputedStyle(resendButton!).minHeight).toBe("44px");
      expect(getComputedStyle(resendButton!).minWidth).toBe("44px");
    } else {
      expect(getComputedStyle(label).display).toBe("none");
    }
    expect(actions[1].querySelectorAll(".action-btn").length).toBe(4);
    resendButton?.click();
    expect(confirmationService.confirm).toHaveBeenCalled();
  });

  it("confirms a resend and reports unsuccessful delivery", async () => {
    await open();
    userService.resendTemporaryPassword.and.returnValue(of({ emailSent: false }));
    component.confirmResend({ ...users[1], active: true, email: "<test>@example.com" });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.header).toBe("Reenviar senha temporária?");
    expect(confirmation.message).toContain("&lt;test&gt;");
    confirmation.accept?.();
    expect(userService.resendTemporaryPassword).toHaveBeenCalledWith(2);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "warn", detail: "O e-mail não foi enviado. Tente novamente." }));
  });

  const chipLabels = (): string[] =>
    Array.from(view().querySelectorAll(".chip-label")).map((label) => label.textContent?.trim() ?? "");

  const removeChip = async (label: string): Promise<void> => {
    const chip = Array.from(view().querySelectorAll(".filter-chip")).find((item) =>
      item.querySelector(".chip-label")?.textContent?.includes(label),
    );
    (chip?.querySelector(".chip-remove") as HTMLButtonElement).click();
    await settle();
  };

  const header = (text: string): HTMLElement =>
    Array.from(view().querySelectorAll<HTMLElement>("th")).find((th) =>
      th.textContent?.trim().startsWith(text),
    ) as HTMLElement;

  beforeEach(() => {
    userService = jasmine.createSpyObj("UserService", ["findAll", "toggleStatus", "delete", "resendTemporaryPassword", "resetTwoFactor"]);
    userService.findAll.and.callFake(() => of(pageOf(users)));
    userService.toggleStatus.and.returnValue(of({ ...users[0], active: false }));

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ id: 1, role: "ADMIN" }) } },
        provideRouter([{ path: "users", component: UserListComponent }]),
        provideLocationMocks(),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: UserService, useValue: userService },
        ConfirmationService,
        MessageService,
      ],
    });
    TestBed.overrideComponent(UserListComponent, { set: { providers: [] } });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const realConfirmation = TestBed.inject(ConfirmationService);
    const realMessages = TestBed.inject(MessageService);
    spyOn(realConfirmation, "confirm");
    spyOn(realMessages, "add");
    confirmationService = realConfirmation as jasmine.SpyObj<ConfirmationService>;
    messageService = realMessages as jasmine.SpyObj<MessageService>;
  });

  describe("loading", () => {
    it("loads the first page sorted by name with no filters", async () => {
      await open();
      expect(userService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual({
        search: null,
        active: null,
        role: null,
        createdFrom: null,
        createdTo: null,
        page: 0,
        size: 20,
        sort: { field: "name", direction: "asc" },
      });
      expect(component.users().length).toBe(2);
      expect(component.totalRecords()).toBe(2);
      expect(component.loading()).toBeFalse();
      expect(view().querySelector(".active-filters")).toBeNull();
    });

    it("shows an error toast when loading fails", async () => {
      userService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.loading()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "error", detail: "Não foi possível carregar os usuários" }),
      );
    });

    it("goes to the last page when the requested one is past the end", async () => {
      userService.findAll.and.callFake((query) =>
        of(
          (query as UserQuery).page === 5
            ? { content: [], totalElements: 45, totalPages: 3, size: 20, number: 5 }
            : pageOf(users, 45),
        ),
      );
      await open("/users?page=5");
      await settle();
      expect(router.url).toBe("/users?page=2");
      expect(lastQuery().page).toBe(2);
    });
  });

  describe("restoring from the URL", () => {
    const url =
      "/users?search=ana&active=false&role=MECANICO&createdFrom=2026-12-01&createdTo=2026-12-20&page=2&sort=email,desc";

    it("sends every filter, the page and the sort to the API", async () => {
      userService.findAll.and.callFake(() => of(pageOf(users, 45)));
      await open(url);
      expect(lastQuery()).toEqual({
        search: "ana",
        active: false,
        role: "MECANICO",
        createdFrom: "2026-12-01",
        createdTo: "2026-12-20",
        page: 2,
        size: 20,
        sort: { field: "email", direction: "desc" },
      });
    });

    it("summarizes the filters as chips with human labels", async () => {
      await open(url);
      expect(chipLabels()).toEqual([
        "Busca: ana",
        "Status: Inativo",
        "Perfil: Mecânico",
        "Cadastro: 01/12/2026 – 20/12/2026",
      ]);
    });

    it("labels the active status", async () => {
      await open("/users?active=true");
      expect(chipLabels()).toEqual(["Status: Ativo"]);
    });

    it("shows the search text and the open advanced panel", async () => {
      await open(url);
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("ana");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (3 ativos)");
    });

    it("shows the page and the sorted column", async () => {
      userService.findAll.and.callFake(() => of(pageOf(users, 45)));
      await open(url);
      expect(component.first()).toBe(40);
      expect(header("Email").getAttribute("aria-sort")).toBe("descending");
    });

    it("opens the unified panel with a role filter", async () => {
      await open("/users?role=ADMIN");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
    });

    it("ignores invalid values", async () => {
      await open("/users?role=admin&active=maybe&createdFrom=2026-99-01&sort=passwordHash,asc&page=-2");
      expect(lastQuery().role).toBeNull();
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().page).toBe(0);
      expect(lastQuery().sort).toEqual({ field: "name", direction: "asc" });
      expect(chipLabels()).toEqual([]);
    });

    it("drops a period whose start is after its end", async () => {
      await open("/users?createdFrom=2026-12-20&createdTo=2026-12-01");
      expect(lastQuery().createdFrom).toBeNull();
      expect(lastQuery().createdTo).toBeNull();
      expect(chipLabels()).toEqual([]);
    });
  });

  describe("changing filters", () => {
    it("filters by status and goes back to the first page", async () => {
      userService.findAll.and.callFake(() => of(pageOf(users, 45)));
      await open("/users?page=2");
      component.onFilter({ search: "", active: false });
      await settle();
      expect(router.url).toBe("/users?active=false");
      expect(lastQuery().active).toBeFalse();
      expect(lastQuery().page).toBe(0);
      expect(chipLabels()).toEqual(["Status: Inativo"]);
    });

    it("filters by role, including mechanics", async () => {
      await open();
      component.onFilter({ search: "", active: null, secondary: "MECANICO" });
      await settle();
      expect(router.url).toBe("/users?role=MECANICO");
      expect(lastQuery().role).toBe("MECANICO");
      expect(chipLabels()).toEqual(["Perfil: Mecânico"]);
    });

    it("combines search, status and role", async () => {
      await open();
      component.onFilter({ search: " ana ", active: true, secondary: "OPERADOR" });
      await settle();
      expect(router.url).toBe("/users?search=ana&active=true&role=OPERADOR");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ search: "ana", active: true, role: "OPERADOR" }),
      );
    });

    it("searches after the user stops typing", async () => {
      await open();
      const input = view().querySelector("input.search-input") as HTMLInputElement;
      input.value = "ana";
      input.dispatchEvent(new Event("input"));
      await flush();
      expect(userService.findAll).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle();
      expect(router.url).toBe("/users?search=ana");
      expect(lastQuery().search).toBe("ana");
      expect(userService.findAll).toHaveBeenCalledTimes(2);
    });

    it("filters by the registration period", async () => {
      await open();
      component.onCreatedPeriodChange({ from: "2026-12-01", to: "2026-12-20" });
      await settle();
      expect(router.url).toBe("/users?createdFrom=2026-12-01&createdTo=2026-12-20");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ createdFrom: "2026-12-01", createdTo: "2026-12-20" }),
      );
      expect(chipLabels()).toEqual(["Cadastro: 01/12/2026 – 20/12/2026"]);
    });

    it("accepts a period with only the start", async () => {
      await open();
      component.onCreatedPeriodChange({ from: "2026-12-10", to: null });
      await settle();
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ createdFrom: "2026-12-10", createdTo: null }),
      );
      expect(chipLabels()).toEqual(["Cadastro: a partir de 10/12/2026"]);
    });

    it("offers every role, mechanic included, and the all option", async () => {
      await open();
      expect(component.roleOptions).toEqual([
        { label: "Todos os perfis", value: null },
        { label: "Administrador", value: "ADMIN" },
        { label: "Operador", value: "OPERADOR" },
        { label: "Mecânico", value: "MECANICO" },
      ]);
    });
  });

  describe("active filter chips", () => {
    it("removes a single filter and reloads", async () => {
      await open("/users?role=ADMIN&active=true&page=1");
      await removeChip("Perfil");
      expect(router.url).toBe("/users?active=true");
      expect(lastQuery().role).toBeNull();
      expect(lastQuery().active).toBeTrue();
      expect(lastQuery().page).toBe(0);
    });

    it("removes both ends of the period with its chip", async () => {
      await open("/users?createdFrom=2026-12-01&createdTo=2026-12-20");
      await removeChip("Cadastro");
      expect(router.url).toBe("/users");
      expect(chipLabels()).toEqual([]);
    });

    it("empties the search box when the search chip is removed", async () => {
      await open("/users?search=ana");
      await removeChip("Busca");
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("");
      expect(lastQuery().search).toBeNull();
    });

    it("clears every filter but keeps the sort", async () => {
      await open("/users?role=ADMIN&active=true&createdFrom=2026-12-01&sort=role,asc");
      (view().querySelector(".clear-all") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/users?sort=role,asc");
      expect(chipLabels()).toEqual([]);
      expect(lastQuery().role).toBeNull();
      expect(lastQuery().sort).toEqual({ field: "role", direction: "asc" });
    });
  });

  describe("sorting", () => {
    it("sorts on the server when a sortable header is clicked", async () => {
      await open();
      header("Perfil").click();
      await settle();
      expect(router.url).toBe("/users?sort=role,asc");
      expect(lastQuery().sort).toEqual({ field: "role", direction: "asc" });
      expect(lastQuery().page).toBe(0);
      expect(header("Perfil").getAttribute("aria-sort")).toBe("ascending");
    });

    it("inverts the direction on the second click", async () => {
      await open("/users?sort=role,asc");
      header("Perfil").click();
      await settle();
      expect(router.url).toBe("/users?sort=role,desc");
      expect(lastQuery().sort).toEqual({ field: "role", direction: "desc" });
    });

    it("keeps the filters when sorting", async () => {
      await open("/users?active=true");
      header("Cadastro").click();
      await settle();
      expect(router.url).toBe("/users?active=true&sort=createdAt,asc");
    });

    it("makes every column except the actions sortable", async () => {
      await open();
      const sortable = Array.from(view().querySelectorAll("th"))
        .filter((th) => th.hasAttribute("aria-sort"))
        .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
      expect(sortable).toEqual(["Nome", "Email", "Perfil", "Status", "Cadastro"]);
      expect(view().querySelectorAll("th").length).toBe(7);
    });

    it("shows the default sort on the name column", async () => {
      await open();
      expect(header("Nome").getAttribute("aria-sort")).toBe("ascending");
    });
  });

  describe("paging", () => {
    it("moves to the next page through the URL", async () => {
      userService.findAll.and.callFake(() => of(pageOf(users, 45)));
      await open();
      (view().querySelector(".p-paginator-next") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/users?page=1");
      expect(lastQuery().page).toBe(1);
    });

    it("does not request the list twice for one change", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      expect(userService.findAll).toHaveBeenCalledTimes(2);
    });
  });

  describe("browser history", () => {
    it("restores the previous filters on back and the next ones on forward", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      component.onFilter({ search: "", active: false });
      await settle();
      const location = TestBed.inject(Location);

      location.back();
      await settle();
      expect(lastQuery().active).toBeTrue();
      expect(chipLabels()).toEqual(["Status: Ativo"]);

      location.back();
      await settle();
      expect(lastQuery().active).toBeNull();
      expect(chipLabels()).toEqual([]);

      location.forward();
      await settle();
      expect(lastQuery().active).toBeTrue();
    });
  });

  describe("changing the status of a user", () => {
    it("asks for confirmation before deactivating", async () => {
      await open();
      component.confirmToggleStatus(users[0]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente desativar o usuário "Admin"?' }),
      );
    });

    it("asks for confirmation before activating", async () => {
      await open();
      component.confirmToggleStatus(users[1]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente ativar o usuário "Marcos"?' }),
      );
    });

    it("toggles through the service and reloads the current page with its filters", async () => {
      await open("/users?role=ADMIN&sort=email,desc");
      userService.findAll.calls.reset();

      component.toggleStatus(users[0]);
      await settle();

      expect(userService.toggleStatus).toHaveBeenCalledWith(1);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: "success", detail: "Usuário desativado com sucesso" }),
      );
      expect(userService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery().role).toBe("ADMIN");
      expect(lastQuery().sort).toEqual({ field: "email", direction: "desc" });
    });

    it("reports an activation", async () => {
      await open();
      component.toggleStatus(users[1]);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Usuário ativado com sucesso" }),
      );
    });

    it("shows the API message when toggling fails", async () => {
      userService.toggleStatus.and.returnValue(
        throwError(() => ({ error: { message: "Você não pode ativar ou desativar a própria conta" } })),
      );
      await open();
      component.toggleStatus(users[0]);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: "error",
          detail: "Você não pode ativar ou desativar a própria conta",
        }),
      );
    });

    it("uses a generic message when the failure has no body", async () => {
      userService.toggleStatus.and.returnValue(throwError(() => ({})));
      await open();
      component.toggleStatus(users[0]);
      expect(messageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: "Não foi possível alterar o status do usuário" }),
      );
    });
  });

  describe("presentation", () => {
    it("maps role labels and severities", async () => {
      await open();
      expect(component.getRoleLabel("ADMIN")).toBe("Administrador");
      expect(component.getRoleLabel("OPERADOR")).toBe("Operador");
      expect(component.getRoleLabel("MECANICO")).toBe("Mecânico");
      expect(component.getRoleSeverity("ADMIN")).toBe("danger");
      expect(component.getRoleSeverity("OPERADOR")).toBe("info");
      expect(component.getRoleSeverity("MECANICO")).toBe("warning");
    });

    it("shows the direct reversal tag only for authorized operators", async () => {
      userService.findAll.and.returnValue(of(pageOf([
        { ...users[0], role: "OPERADOR", canReversePayments: true },
        { ...users[1], role: "OPERADOR", canReversePayments: false },
      ])));
      await open();
      const rows = view().querySelectorAll("tbody tr");
      expect(rows[0].textContent).toContain("Estorna direto");
      expect(rows[1].textContent).not.toContain("Estorna direto");
    });

    it("shows the rows with role, status and registration date", async () => {
      await open();
      const rows = Array.from(view().querySelectorAll("tbody tr"));
      const cells = (row: Element): string[] =>
        Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent?.trim() ?? "");
      expect(cells(rows[0]).slice(0, 5)).toEqual(["Admin", "a@a.com", "Administrador", "Ativo", "01/12/2026"]);
      expect(cells(rows[1]).slice(0, 5)).toEqual(["Marcos", "m@a.com", "Mecânico", "Inativo", "05/12/2026"]);
    });

    it("labels the registration period filter", async () => {
      await open();
      const labels = Array.from(view().querySelectorAll(".panel-body legend, .panel-body label")).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(jasmine.arrayContaining(["Data de cadastro"]));
    });

    it("shows the empty state", async () => {
      userService.findAll.and.callFake(() => of(pageOf([])));
      await open();
      expect(view().querySelector(".empty-state")?.textContent).toContain("Nenhum usuário encontrado");
    });
  });

  it("confirms deletion with escaped names and refreshes on success", async () => {
    await open();
    userService.delete.and.returnValue(of(void 0));
    component.confirmDelete({ ...users[1], name: "<b>" });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.header).toBe("Excluir usuário?");
    expect(confirmation.message).toContain("&lt;b&gt;");
    expect(confirmation.defaultFocus).toBe("reject");
    expect(confirmation.acceptLabel).toBe("Excluir");
    expect(confirmation.rejectLabel).toBe("Cancelar");
    expect(userService.delete).not.toHaveBeenCalled();
    userService.findAll.calls.reset();
    confirmation.accept?.();
    expect(userService.delete).toHaveBeenCalledWith(users[1].id!);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: "success", detail: "Usuário excluído com sucesso.",
    }));
    expect(userService.findAll).toHaveBeenCalled();
  });

  for (const status of [400, 404, 409, 500]) {
    it(`handles deletion failure with status ${status}`, async () => {
    await open();
    userService.delete.and.returnValue(throwError(() => ({ status, error: { message: "API message" } })));
      component.confirmDelete(users[1]);
      confirmationService.confirm.calls.mostRecent().args[0].accept?.();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: status === 409 ? "warn" : "error",
        detail: status === 500 ? "Não foi possível excluir o usuário" : "API message",
      }));
    });
  }

  it("disables deletion of the signed-in user", async () => {
    await open();
    const buttons = view().querySelectorAll<HTMLButtonElement>('button[aria-label="Excluir"]');
    expect(buttons[0].disabled).toBeTrue();
    expect(buttons[1].disabled).toBeFalse();
    component.confirmDelete(users[0]);
    expect(confirmationService.confirm).not.toHaveBeenCalled();
  });


  it("returns to the previous page after deleting its last row and preserves filters", async () => {
    userService.findAll.and.returnValue(of(pageOf(users, 21)));
    await open("/users?active=true&page=1");
    userService.delete.and.returnValue(of(void 0));
    userService.findAll.and.callFake((query) =>
      of(query?.page === 1 ? pageOf([], 20) : pageOf(users, 20)),
    );
    component.confirmDelete(users[1]);
    confirmationService.confirm.calls.mostRecent().args[0].accept?.();
    await settle();
    expect(lastQuery().page).toBe(0);
    expect(lastQuery().active).toBeTrue();
  });

  it("hides deletion for operators", async () => {
    spyOn(TestBed.inject(AuthService), "currentUser").and.returnValue({
      id: 1, name: "Operador", email: "operator@demo.com", role: "OPERADOR", canReversePayments: false, active: true,
    });
    await open();
    expect(view().querySelector('button[aria-label="Excluir"]')).toBeNull();
    component.confirmDelete(users[1]);
    expect(confirmationService.confirm).not.toHaveBeenCalled();
  });

  it("exports with the current filters and pagination independent of the visible page", async () => {
    await open("/users?search=teste");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(userService.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ search: "teste", page: 0, size: 100 }));
  });
});
