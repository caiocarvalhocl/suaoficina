import { ExportService } from "@core/services/export.service";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { Router, provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ConfirmationService, MessageService } from "primeng/api";
import { of, throwError } from "rxjs";

import { ProductListComponent } from "./product-list.component";
import { Product, ProductQuery, ProductService } from "../../../core/services/product.service";
import { Category, CategoryService } from "../../../core/services/category.service";
import { providePtBrLocale } from "../../../core/config/locale";
import { provideSignedInAs } from "@core/auth/permission.testing";
import { Page } from "@shared/types/Page";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("ProductListComponent", () => {
  let harness: RouterTestingHarness;
  let component: ProductListComponent;
  let router: Router;
  let productService: jasmine.SpyObj<ProductService>;
  let categoryService: jasmine.SpyObj<CategoryService>;
  let confirmationService: jasmine.SpyObj<ConfirmationService>;
  let messageService: jasmine.SpyObj<MessageService>;

  const products: Product[] = [
    {
      id: 1,
      name: "Óleo 10W40",
      barcode: "7891",
      categoryName: "Lubrificantes",
      costPrice: 20,
      salePrice: 35,
      stockQuantity: 50,
      minimumStock: 10,
      unit: "UN",
      active: true,
      lowStock: false,
    },
    {
      id: 2,
      name: "Pastilha de freio",
      categoryName: "Freios",
      costPrice: 30,
      salePrice: 60,
      stockQuantity: 2,
      minimumStock: 6,
      unit: "UN",
      active: false,
      lowStock: true,
    },
  ];

  const categories: Category[] = [
    { id: 1, name: "Lubrificantes", active: true },
    { id: 2, name: "Freios", active: true },
    { id: 3, name: "Antiga", active: false },
  ];

  const pageOf = (content: Product[], totalElements = content.length): Page<Product> => ({
    content,
    totalElements,
    totalPages: Math.max(Math.ceil(totalElements / 20), 1),
    size: 20,
    number: 0,
  });

  const lastQuery = (): ProductQuery => productService.findAll.calls.mostRecent().args[0] as ProductQuery;
  const view = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await flush();
    harness.detectChanges();
  };

  const open = async (url = "/products"): Promise<void> => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, ProductListComponent);
    await settle();
  };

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
    productService = jasmine.createSpyObj("ProductService", ["findAll", "toggleStatus", "delete", "countLowStock"]);
    productService.findAll.and.callFake(() => of(pageOf(products)));
    productService.toggleStatus.and.returnValue(of({} as Product));
    productService.countLowStock.and.returnValue(of({ count: 3 }));
    categoryService = jasmine.createSpyObj("CategoryService", ["findAll"]);
    categoryService.findAll.and.returnValue(
      of({ content: categories, totalElements: 3, totalPages: 1, size: 100, number: 0 }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideSignedInAs("ADMIN"),
        provideRouter([{ path: "products", component: ProductListComponent }]),
        provideLocationMocks(),
        provideNoopAnimations(),
        providePtBrLocale(),
        { provide: ProductService, useValue: productService },
        { provide: CategoryService, useValue: categoryService },
        ConfirmationService,
        MessageService,
      ],
    });
    TestBed.overrideComponent(ProductListComponent, { set: { providers: [] } });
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
      expect(productService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery()).toEqual({
        search: null,
        active: null,
        categoryId: null,
        stockSituation: null,
        movementType: null,
        movementFrom: null,
        movementTo: null,
        page: 0,
        size: 20,
        sort: { field: "name", direction: "asc" },
      });
      expect(component.products().length).toBe(2);
      expect(component.totalRecords()).toBe(2);
      expect(component.loading()).toBeFalse();
      expect(view().querySelector(".active-filters")).toBeNull();
    });

    it("loads the low stock count for the alert", async () => {
      await open();
      expect(productService.countLowStock).toHaveBeenCalled();
      expect(component.lowStockCount()).toBe(3);
      expect(view().querySelector(".low-stock-alert")?.textContent).toContain("3 produto(s) com estoque baixo");
    });

    it("hides the alert when no product is low on stock", async () => {
      productService.countLowStock.and.returnValue(of({ count: 0 }));
      await open();
      expect(view().querySelector(".low-stock-alert")).toBeNull();
    });

    it("shows an error toast when loading fails", async () => {
      productService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.loading()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
    });

    it("goes to the last page when the requested one is past the end", async () => {
      productService.findAll.and.callFake((query) =>
        of(
          (query as ProductQuery).page === 5
            ? { content: [], totalElements: 45, totalPages: 3, size: 20, number: 5 }
            : pageOf(products, 45),
        ),
      );
      await open("/products?page=5");
      await settle();
      expect(router.url).toBe("/products?page=2");
      expect(lastQuery().page).toBe(2);
    });

    it("offers every category, flagging the inactive ones", async () => {
      await open();
      expect(component.categoryOptions()).toEqual([
        { label: "Todas as categorias", value: null },
        { label: "Lubrificantes", value: 1 },
        { label: "Freios", value: 2 },
        { label: "Antiga (inativa)", value: 3 },
      ]);
    });

    it("keeps only the all option when the categories cannot be loaded", async () => {
      categoryService.findAll.and.returnValue(throwError(() => new Error("boom")));
      await open();
      expect(component.categoryOptions()).toEqual([{ label: "Todas as categorias", value: null }]);
      expect(component.products().length).toBe(2);
    });
  });

  describe("restoring from the URL", () => {
    const url =
      "/products?search=oleo&active=true&categoryId=2&stockSituation=LOW&movementType=OUT" +
      "&movementFrom=2026-12-01&movementTo=2026-12-20&page=2&sort=salePrice,desc";

    it("sends every filter, the page and the sort to the API", async () => {
      productService.findAll.and.callFake(() => of(pageOf(products, 45)));
      await open(url);
      expect(lastQuery()).toEqual({
        search: "oleo",
        active: true,
        categoryId: 2,
        stockSituation: "LOW",
        movementType: "OUT",
        movementFrom: "2026-12-01",
        movementTo: "2026-12-20",
        page: 2,
        size: 20,
        sort: { field: "salePrice", direction: "desc" },
      });
    });

    it("summarizes the filters as chips with human labels", async () => {
      await open(url);
      expect(chipLabels()).toEqual([
        "Busca: oleo",
        "Status: Ativo",
        "Estoque: Estoque baixo (inclui zerado)",
        "Categoria: Freios",
        "Tipo de movimentação: Saída",
        "Período da movimentação: 01/12/2026 – 20/12/2026",
      ]);
    });

    it("labels the inactive status and the zeroed stock", async () => {
      await open("/products?active=false&stockSituation=ZERO");
      expect(chipLabels()).toEqual(["Status: Inativo", "Estoque: Zerado"]);
    });

    it("labels the normal stock, the adjustment and a period with only a start", async () => {
      await open("/products?stockSituation=NORMAL&movementType=ADJUSTMENT&movementFrom=2026-12-01");
      expect(chipLabels()).toEqual([
        "Estoque: Normal",
        "Tipo de movimentação: Ajuste",
        "Período da movimentação: a partir de 01/12/2026",
      ]);
    });

    it("keeps the id as the category label while it is unknown", async () => {
      await open("/products?categoryId=77");
      expect(chipLabels()).toEqual(["Categoria: #77"]);
    });

    it("shows the search text and the open advanced panel", async () => {
      await open(url);
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("oleo");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (5 ativos)");
    });

    it("opens the unified panel when basic filters are active", async () => {
      await open("/products?search=oleo&active=false&stockSituation=ZERO");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-expanded")).toBe("true");
      expect(view().querySelector(".filter-button")?.getAttribute("aria-label")).toBe("Filtros (2 ativos)");
    });

    it("clears all filters from the unified panel while preserving search", async () => {
      await open(url);
      const funnel = view().querySelector(".filter-button") as HTMLButtonElement;
      const panel = view().querySelector(".panel-body") as HTMLElement;
      expect(panel.hidden).toBeFalse();
      expect(panel.querySelector("label")?.textContent).toBe("Status");
      expect(panel.querySelectorAll("p-dropdown").length).toBeGreaterThan(2);
      expect(view().querySelector("p-overlaypanel")).toBeNull();
      (panel.querySelector(".footer-actions button") as HTMLButtonElement).click();
      await settle();
      expect(chipLabels()).toEqual(["Busca: oleo"]);
      expect(lastQuery().search).toBe("oleo");
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().stockSituation).toBeNull();
      expect(lastQuery().categoryId).toBeNull();
      expect(funnel.getAttribute("aria-label")).toBe("Filtros");
      expect(funnel.classList.contains("has-filters")).toBeFalse();
      funnel.click();
      harness.detectChanges();
      expect(panel.hidden).toBeTrue();
    });

    it("shows the page and the sorted column", async () => {
      productService.findAll.and.callFake(() => of(pageOf(products, 45)));
      await open(url);
      expect(component.first()).toBe(40);
      expect(header("Preço Venda").getAttribute("aria-sort")).toBe("descending");
    });

    it("ignores invalid values", async () => {
      await open(
        "/products?active=maybe&stockSituation=NOPE&movementType=SWAP&categoryId=abc&movementFrom=2026-99-01&sort=costPrice,asc&page=-2",
      );
      expect(lastQuery()).toEqual({
        search: null,
        active: null,
        categoryId: null,
        stockSituation: null,
        movementType: null,
        movementFrom: null,
        movementTo: null,
        page: 0,
        size: 20,
        sort: { field: "name", direction: "asc" },
      });
      expect(chipLabels()).toEqual([]);
    });

    it("drops a movement period whose start is after its end", async () => {
      await open("/products?movementFrom=2026-12-20&movementTo=2026-12-01&movementType=IN");
      expect(lastQuery().movementFrom).toBeNull();
      expect(lastQuery().movementTo).toBeNull();
      expect(chipLabels()).toEqual(["Tipo de movimentação: Entrada"]);
    });
  });

  describe("changing filters", () => {
    it("filters by the chosen status and goes back to the first page", async () => {
      productService.findAll.and.callFake(() => of(pageOf(products, 45)));
      await open("/products?page=2");
      component.onFilter({ search: "", active: false });
      await settle();
      expect(router.url).toBe("/products?active=false");
      expect(lastQuery().active).toBeFalse();
      expect(lastQuery().page).toBe(0);
      expect(chipLabels()).toEqual(["Status: Inativo"]);
    });

    it("lists only active products", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      expect(lastQuery().active).toBeTrue();
      expect(chipLabels()).toEqual(["Status: Ativo"]);
    });

    it("combines the search, status and stock situation", async () => {
      await open();
      component.onFilter({ search: " oleo ", active: true, secondary: "ZERO" });
      await settle();
      expect(router.url).toBe("/products?search=oleo&active=true&stockSituation=ZERO");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ search: "oleo", active: true, stockSituation: "ZERO" }),
      );
    });

    it("searches by barcode after the user stops typing", async () => {
      await open();
      const input = view().querySelector("input.search-input") as HTMLInputElement;
      input.value = "7891";
      input.dispatchEvent(new Event("input"));
      await flush();
      expect(productService.findAll).toHaveBeenCalledTimes(1);
      await new Promise((resolve) => setTimeout(resolve, 600));
      await settle();
      expect(router.url).toBe("/products?search=7891");
      expect(lastQuery().search).toBe("7891");
      expect(productService.findAll).toHaveBeenCalledTimes(2);
    });

    it("filters by category", async () => {
      await open();
      component.onCategoryChange(2);
      await settle();
      expect(router.url).toBe("/products?categoryId=2");
      expect(lastQuery().categoryId).toBe(2);
      expect(chipLabels()).toEqual(["Categoria: Freios"]);
    });

    it("filters by movement type alone", async () => {
      await open();
      component.onMovementTypeChange("IN");
      await settle();
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ movementType: "IN", movementFrom: null, movementTo: null }),
      );
      expect(chipLabels()).toEqual(["Tipo de movimentação: Entrada"]);
    });

    it("filters by movement period alone", async () => {
      await open();
      component.onMovementPeriodChange({ from: "2026-12-01", to: "2026-12-20" });
      await settle();
      expect(router.url).toBe("/products?movementFrom=2026-12-01&movementTo=2026-12-20");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ movementType: null, movementFrom: "2026-12-01", movementTo: "2026-12-20" }),
      );
      expect(chipLabels()).toEqual(["Período da movimentação: 01/12/2026 – 20/12/2026"]);
    });

    it("sends the movement type and period together", async () => {
      await open();
      component.onMovementTypeChange("OUT");
      await settle();
      component.onMovementPeriodChange({ from: "2026-12-01", to: null });
      await settle();
      expect(router.url).toBe("/products?movementType=OUT&movementFrom=2026-12-01");
      expect(lastQuery()).toEqual(
        jasmine.objectContaining({ movementType: "OUT", movementFrom: "2026-12-01", movementTo: null }),
      );
    });

    it("chooses a period shortcut inside the movement filter", async () => {
      await open();
      const shortcut = Array.from(view().querySelectorAll<HTMLButtonElement>(".period-presets button")).find(
        (button) => button.textContent?.trim() === "Este mês",
      ) as HTMLButtonElement;
      shortcut.click();
      await settle();
      expect(lastQuery().movementFrom).toMatch(/^\d{4}-\d{2}-01$/);
      expect(lastQuery().movementTo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(chipLabels()[0]).toContain("Período da movimentação");
    });

    it("explains that the movement type and period refer to the same movement", async () => {
      await open();
      const group = view().querySelector(".panel-body") as HTMLElement;
      expect(group.querySelector(".filter-hint")?.textContent).toContain("mesma movimentação");
      expect(group.querySelector("#movement-type-filter")).not.toBeNull();
      expect(group.querySelector("app-period-filter")).not.toBeNull();
    });

    it("does not request the list twice for one change", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      expect(productService.findAll).toHaveBeenCalledTimes(2);
    });
  });

  describe("presentation", () => {
    it("displays available fiscal data", async () => {
      productService.findAll.and.returnValue(of(pageOf([{ ...products[0], ncm: "12345678", origin: 0 }])));
      await open();
      expect(view().querySelector("details")?.textContent).toContain("12345678");
      expect(view().querySelector("details")?.textContent).toContain("Origem0");
    });
    it("offers the stock situations with their labels", async () => {
      await open();
      expect(component.stockSituationOptions).toEqual([
        { label: "Todas as situações", value: null },
        { label: "Estoque baixo (inclui zerado)", value: "LOW" },
        { label: "Zerado", value: "ZERO" },
        { label: "Normal", value: "NORMAL" },
      ]);
    });

    it("offers the movement types with their labels", async () => {
      await open();
      expect(component.movementTypeOptions).toEqual([
        { label: "Todos os tipos", value: null },
        { label: "Entrada", value: "IN" },
        { label: "Saída", value: "OUT" },
        { label: "Ajuste", value: "ADJUSTMENT" },
      ]);
    });

    it("labels the filters of the advanced panel", async () => {
      await open();
      const labels = Array.from(view().querySelectorAll(".panel-body legend, .panel-body label")).map((el) =>
        el.textContent?.trim(),
      );
      expect(labels).toEqual(
        jasmine.arrayContaining([
          "Categoria",
          "Tipo de movimentação",
          "Período da movimentação",
        ]),
      );
    });

    it("shows the empty state", async () => {
      productService.findAll.and.callFake(() => of(pageOf([])));
      await open();
      expect(view().querySelector(".empty-state")?.textContent).toContain("Nenhum produto encontrado");
    });

    it("links to the stock movement of each product", async () => {
      await open();
      expect(view().querySelector('tbody a[href="/products/1/stock"]')).not.toBeNull();
    });
  });

  describe("active filter chips", () => {
    it("removes a single filter and reloads", async () => {
      await open("/products?active=true&categoryId=1&page=1");
      await removeChip("Status");
      expect(router.url).toBe("/products?categoryId=1");
      expect(lastQuery().active).toBeNull();
      expect(lastQuery().categoryId).toBe(1);
      expect(lastQuery().page).toBe(0);
    });

    it("removes both ends of the period with its chip", async () => {
      await open("/products?movementFrom=2026-12-01&movementTo=2026-12-20&movementType=IN");
      await removeChip("Período");
      expect(router.url).toBe("/products?movementType=IN");
      expect(chipLabels()).toEqual(["Tipo de movimentação: Entrada"]);
    });

    it("empties the search box when the search chip is removed", async () => {
      await open("/products?search=oleo");
      await removeChip("Busca");
      expect((view().querySelector("input.search-input") as HTMLInputElement).value).toBe("");
      expect(lastQuery().search).toBeNull();
    });

    it("clears every filter but keeps the sort", async () => {
      await open("/products?active=true&stockSituation=LOW&movementType=IN&sort=stockQuantity,asc");
      (view().querySelector(".clear-all") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/products?sort=stockQuantity,asc");
      expect(chipLabels()).toEqual([]);
      expect(lastQuery().stockSituation).toBeNull();
      expect(lastQuery().sort).toEqual({ field: "stockQuantity", direction: "asc" });
    });
  });

  describe("sorting", () => {
    it("sorts on the server when a sortable header is clicked", async () => {
      await open();
      header("Categoria").click();
      await settle();
      expect(router.url).toBe("/products?sort=category.name,asc");
      expect(lastQuery().sort).toEqual({ field: "category.name", direction: "asc" });
      expect(lastQuery().page).toBe(0);
      expect(header("Categoria").getAttribute("aria-sort")).toBe("ascending");
    });

    it("inverts the direction on the second click", async () => {
      await open("/products?sort=stockQuantity,asc");
      header("Estoque").click();
      await settle();
      expect(router.url).toBe("/products?sort=stockQuantity,desc");
      expect(lastQuery().sort).toEqual({ field: "stockQuantity", direction: "desc" });
    });

    it("keeps the filters when sorting", async () => {
      await open("/products?active=true&stockSituation=LOW");
      header("Preço Venda").click();
      await settle();
      expect(router.url).toBe("/products?active=true&stockSituation=LOW&sort=salePrice,asc");
    });

    it("goes back to the first page when sorting", async () => {
      productService.findAll.and.callFake(() => of(pageOf(products, 45)));
      await open("/products?page=2");
      header("Status").click();
      await settle();
      expect(router.url).toBe("/products?sort=active,asc");
      expect(lastQuery().page).toBe(0);
    });

    it("makes only the columns of the whitelist sortable, never the cost", async () => {
      await open();
      const sortable = Array.from(view().querySelectorAll("th"))
        .filter((th) => th.hasAttribute("aria-sort"))
        .map((th) => th.textContent?.trim().replace(/\s+/g, " "));
      expect(sortable).toEqual(["Produto", "Categoria", "Preço Venda", "Estoque", "Status"]);
      expect(header("Preço Custo").hasAttribute("aria-sort")).toBeFalse();
      expect(view().querySelectorAll("th").length).toBe(7);
    });

    it("shows the default sort on the product column", async () => {
      await open();
      expect(header("Produto").getAttribute("aria-sort")).toBe("ascending");
    });
  });

  describe("paging", () => {
    it("moves to the next page through the URL", async () => {
      productService.findAll.and.callFake(() => of(pageOf(products, 45)));
      await open();
      (view().querySelector(".p-paginator-next") as HTMLButtonElement).click();
      await settle();
      expect(router.url).toBe("/products?page=1");
      expect(lastQuery().page).toBe(1);
    });
  });

  describe("browser history", () => {
    it("restores the previous filters on back and the next ones on forward", async () => {
      await open();
      component.onFilter({ search: "", active: true });
      await settle();
      component.onCategoryChange(2);
      await settle();
      const location = TestBed.inject(Location);

      location.back();
      await settle();
      expect(lastQuery().categoryId).toBeNull();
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

  describe("changing the status of a product", () => {
    it("asks for confirmation before deactivating an active product", async () => {
      await open();
      component.confirmToggleStatus(products[0]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ message: 'Deseja realmente desativar o produto "Óleo 10W40"?' }),
      );
    });

    it("asks for confirmation before activating an inactive product", async () => {
      await open();
      component.confirmToggleStatus(products[1]);
      expect(confirmationService.confirm).toHaveBeenCalledWith(
        jasmine.objectContaining({ acceptLabel: "Sim, ativar" }),
      );
    });

    it("toggles through the service and reloads the current page and the alert", async () => {
      productService.countLowStock.calls.reset();
      await open("/products?active=true&page=1");
      productService.findAll.calls.reset();
      productService.countLowStock.calls.reset();

      component.toggleStatus(products[0]);
      await settle();

      expect(productService.toggleStatus).toHaveBeenCalledWith(1);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
      expect(productService.findAll).toHaveBeenCalledTimes(1);
      expect(lastQuery().active).toBeTrue();
      expect(productService.countLowStock).toHaveBeenCalledTimes(1);
    });

    it("reports a failure to toggle", async () => {
      productService.toggleStatus.and.returnValue(throwError(() => new Error("boom")));
      await open();
      component.toggleStatus(products[0]);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "error" }));
    });
  });

  describe("getStockSeverity", () => {
    it("returns danger for low stock", async () => {
      await open();
      expect(component.getStockSeverity({ name: "X", salePrice: 1, stockQuantity: 2, minimumStock: 10, lowStock: true })).toBe("danger");
    });

    it("returns warning for stock near the minimum", async () => {
      await open();
      expect(component.getStockSeverity({ name: "X", salePrice: 1, stockQuantity: 15, minimumStock: 10, lowStock: false })).toBe("warning");
    });

    it("returns success for healthy stock", async () => {
      await open();
      expect(component.getStockSeverity({ name: "X", salePrice: 1, stockQuantity: 100, minimumStock: 10, lowStock: false })).toBe("success");
    });
  });

  it("confirms deletion with escaped names and refreshes on success", async () => {
    await open();
    productService.delete.and.returnValue(of(void 0));
    component.confirmDelete({ ...products[0], name: "<b>" });
    const confirmation = confirmationService.confirm.calls.mostRecent().args[0];
    expect(confirmation.header).toBe("Excluir produto?");
    expect(confirmation.message).toContain("&lt;b&gt;");
    expect(confirmation.defaultFocus).toBe("reject");
    expect(confirmation.acceptLabel).toBe("Excluir");
    expect(confirmation.rejectLabel).toBe("Cancelar");
    expect(productService.delete).not.toHaveBeenCalled();
    productService.findAll.calls.reset();
    confirmation.accept?.();
    expect(productService.delete).toHaveBeenCalledWith(products[0].id!);
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: "success", detail: "Produto excluído com sucesso.",
    }));
    expect(productService.findAll).toHaveBeenCalled();
  });

  for (const status of [400, 404, 409, 500]) {
    it(`handles deletion failure with status ${status}`, async () => {
    await open();
    productService.delete.and.returnValue(throwError(() => ({ status, error: { message: "API message" } })));
      component.confirmDelete(products[0]);
      confirmationService.confirm.calls.mostRecent().args[0].accept?.();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: status === 409 ? "warn" : "error",
        detail: status === 500 ? "Não foi possível excluir o produto" : "API message",
      }));
    });
  }


  it("returns to the previous page after deleting its last row and preserves filters", async () => {
    productService.findAll.and.returnValue(of(pageOf(products, 21)));
    await open("/products?active=true&page=1");
    productService.delete.and.returnValue(of(void 0));
    productService.findAll.and.callFake((query) =>
      of(query?.page === 1 ? pageOf([], 20) : pageOf(products, 20)),
    );
    component.confirmDelete(products[0]);
    confirmationService.confirm.calls.mostRecent().args[0].accept?.();
    await settle();
    expect(lastQuery().page).toBe(0);
    expect(lastQuery().active).toBeTrue();
  });

  it("exports with the current filters and pagination independent of the visible page", async () => {
    await open("/products?search=teste");
    const exporter = spyOn(TestBed.inject(ExportService), "export").and.returnValue(of({ count: 0, done: true, warning: "" }));
    harness.routeNativeElement?.querySelector<HTMLButtonElement>("app-export-button button")?.click();
    expect(exporter).toHaveBeenCalled();
    exporter.calls.mostRecent().args[1](0, 100).subscribe();
    expect(productService.findAll).toHaveBeenCalledWith(jasmine.objectContaining({ search: "teste", page: 0, size: 100 }));
  });
});
