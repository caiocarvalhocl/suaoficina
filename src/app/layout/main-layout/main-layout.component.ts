import { Component, HostListener, OnInit, ViewChild, ChangeDetectorRef, DestroyRef, computed, inject } from "@angular/core";
import { CommonModule } from "@angular/common";
import { NavigationEnd, Router, RouterOutlet, RouterLink, RouterLinkActive } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { filter } from "rxjs";
import { ButtonModule } from "primeng/button";
import { AvatarModule } from "primeng/avatar";
import { MenuModule, Menu } from "primeng/menu";
import { TooltipModule } from "primeng/tooltip";
import { MenuItem } from "primeng/api";
import { AuthService } from "../../core/services/auth.service";
import { PermissionService } from "../../core/auth/permission.service";
import { TagModule } from "primeng/tag";
import { AvatarService } from "../../core/services/avatar.service";
import { ThemeService } from "../../core/services/theme.service";
import { DemoBannerComponent } from "../../shared/components/demo-banner/demo-banner.component";

interface NavLink {
  label: string;
  icon: string;
  routerLink: string;
  visible?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  icon: string;
  children: NavLink[];
  visible?: boolean;
}

const NAV_GROUPS_KEY = "suaoficina.nav.groups";

@Component({
  selector: "app-main-layout",
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    TagModule,
    RouterLinkActive,
    ButtonModule,
    AvatarModule,
    MenuModule,
    TooltipModule,
    DemoBannerComponent,
  ],
  templateUrl: "./main-layout.component.html",
  styleUrls: ["./main-layout.component.scss"],
})
export class MainLayoutComponent implements OnInit {
  @ViewChild("menu") sidebarMenu!: Menu;

  private readonly permissions = inject(PermissionService);

  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly dashboard: NavLink = { label: "Dashboard", icon: "pi pi-home", routerLink: "/dashboard" };

  private readonly menuGroups = computed<NavGroup[]>(() => {
    const can = this.permissions.can();
    return [
      {
        id: "service",
        label: "Atendimento",
        icon: "pi pi-wrench",
        children: [
          { label: "Agenda", icon: "pi pi-calendar", routerLink: "/agenda" },
          { label: "Ordens de Serviço", icon: "pi pi-file-edit", routerLink: "/service-orders" },
          { label: "Revisões", icon: "pi pi-bell", routerLink: "/revisions" },
          { label: "Vendas de balcão", icon: "pi pi-shopping-cart", routerLink: "/sales", visible: can.manageSales },
        ],
      },
      {
        id: "registry",
        label: "Cadastros",
        icon: "pi pi-folder",
        children: [
          { label: "Clientes", icon: "pi pi-users", routerLink: "/clients", visible: can.viewClients },
          { label: "Veículos", icon: "pi pi-car", routerLink: "/vehicles" },
          { label: "Categorias", icon: "pi pi-tags", routerLink: "/categories" },
          { label: "Produtos", icon: "pi pi-box", routerLink: "/products" },
          { label: "Fornecedores", icon: "pi pi-truck", routerLink: "/suppliers", visible: can.manageSuppliers },
          { label: "Serviços", icon: "pi pi-list", routerLink: "/service-catalog", visible: can.manageServiceCatalog },
        ],
      },
      {
        id: "reports",
        label: "Relatórios",
        icon: "pi pi-chart-line",
        children: [
          { label: "Faturamento", icon: "pi pi-chart-line", routerLink: "/reports/revenue", visible: can.viewRevenue },
          { label: "Produtividade", icon: "pi pi-chart-bar", routerLink: "/reports/mechanics", visible: can.viewMechanicReport },
        ],
      },
      {
        id: "financial",
        label: "Financeiro",
        icon: "pi pi-wallet",
        children: [
          { label: "Contas a pagar", icon: "pi pi-credit-card", routerLink: "/payables", visible: can.managePayables },
          { label: "Recebimentos", icon: "pi pi-money-bill", routerLink: "/reports/receipts", visible: can.viewFinancialReports },
          { label: "Inadimplência", icon: "pi pi-exclamation-circle", routerLink: "/reports/delinquency", visible: can.viewFinancialReports },
          { label: "Caixa do dia", icon: "pi pi-calculator", routerLink: "/reports/daily-cash", visible: can.viewDailyCash },
        ],
      },
      {
        id: "fiscal",
        label: "Fiscal",
        icon: "pi pi-file",
        children: [
          { label: "Notas fiscais", icon: "pi pi-file", routerLink: "/fiscal/documents", visible: can.manageFiscalDocuments },
          { label: "Prontidão fiscal", icon: "pi pi-check-square", routerLink: "/settings/fiscal", visible: can.viewFiscalReadiness },
        ],
      },
      {
        id: "administration",
        label: "Administração",
        icon: "pi pi-cog",
        children: [
          { label: "Usuários", icon: "pi pi-user-edit", routerLink: "/users", visible: can.manageUsers },
          { label: "Oficina", icon: "pi pi-building", routerLink: "/settings/workshop", visible: can.manageUsers },
          { label: "Auditoria", icon: "pi pi-list", routerLink: "/audit", visible: can.viewAudit },
        ],
      },
    ];
  });

  readonly visibleGroups = computed(() =>
    this.menuGroups()
      .map(group => ({ ...group, children: group.children.filter(child => child.visible !== false) }))
      .filter(group => group.visible !== false && group.children.length > 0)
  );

  private openGroups = new Set<string>();

  collapsed = false;
  mobileOpen = false;
  isMobile = false;

  readonly avatar = inject(AvatarService);
  readonly theme = inject(ThemeService);

  constructor(
    public authService: AuthService,
    private changeDetectorRef: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.updateViewport();
    this.restoreOpenGroups();
    this.openActiveGroup();
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.openActiveGroup());
  }

  isGroupOpen(group: NavGroup): boolean {
    return this.openGroups.has(group.id);
  }

  toggleGroup(group: NavGroup): void {
    if (this.isGroupOpen(group)) {
      this.openGroups.delete(group.id);
    } else {
      this.openGroups.add(group.id);
    }
    this.saveOpenGroups();
  }

  private restoreOpenGroups(): void {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(NAV_GROUPS_KEY) ?? "[]");
      if (Array.isArray(stored)) {
        this.openGroups = new Set(this.menuGroups()
          .map(group => group.id)
          .filter(id => stored.includes(id)));
      }
    } catch {
      this.openGroups.clear();
    }
  }

  private saveOpenGroups(): void {
    try {
      localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify([...this.openGroups]));
    } catch {
      return;
    }
  }

  private openActiveGroup(): void {
    const group = this.visibleGroups().find(group => group.children.some(child =>
      this.router.isActive(child.routerLink, {
        paths: "subset",
        queryParams: "ignored",
        matrixParams: "ignored",
        fragment: "ignored",
      })
    ));
    if (group && !this.isGroupOpen(group)) {
      this.openGroups.add(group.id);
      this.saveOpenGroups();
    }
  }

  @HostListener("window:resize")
  updateViewport(): void {
    this.isMobile = window.innerWidth <= 992;
    if (!this.isMobile) {
      this.mobileOpen = false;
    }
  }

  toggleSidebar(): void {
    if (this.isMobile) {
      this.mobileOpen = !this.mobileOpen;
    } else {
      this.collapsed = !this.collapsed;
    }
  }

  closeMobile(): void {
    this.mobileOpen = false;
  }

  toggleSidebarMenu(event: Event): void {
    if (this.collapsed && !this.isMobile) {
      this.collapsed = false;
      this.changeDetectorRef.detectChanges();
    }
    this.sidebarMenu.toggle(event);
  }

  userMenuItems: MenuItem[] = [
    { label: "Meu Perfil", icon: "pi pi-user", routerLink: "/myprofile" },
    { separator: true },
    {
      label: "Sair",
      icon: "pi pi-sign-out",
      command: () => this.authService.logout(),
    },
  ];
}
