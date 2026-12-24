import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate } from "@shared/utils/csv-export.util";
import { PermissionService } from "@core/auth/permission.service";
import { HttpErrorResponse } from "@angular/common/http";
import { describeApiError } from "@shared/utils/api-error.util";
import { escapeHtml } from "@shared/utils/escape-html.util";
import {
  AfterViewChecked,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CommonModule, DatePipe } from "@angular/common";
import { RouterLink } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { TagModule } from "primeng/tag";
import { ConfirmDialogModule } from "primeng/confirmdialog";
import { ToastModule } from "primeng/toast";
import { ConfirmationService, MessageService } from "primeng/api";
import { Observable, Subject, catchError, map, merge, of, switchMap, tap } from "rxjs";
import { UserService, User, Page } from "../../../core/services/user.service";
import { TooltipModule } from "primeng/tooltip";
import { AuthService, UserRole } from "../../../core/services/auth.service";
import { TableActionsComponent } from "@shared/components/table-actions/table-actions.component";
import {
  FilterState,
  TableFilterComponent,
} from "@shared/components/table-filter/table-filter.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import { Severity } from "@shared/types/Severity";
import { USER_ROLE_LABELS, roleLabel, roleSeverity } from "@shared/utils/user-role.util";
import {
  ActiveFilterChip,
  periodChip,
  presentChips,
  valueChip,
} from "@shared/filters/filter-chips";
import { ListTableAdapter } from "@shared/filters/list-table-adapter";
import { ListState, UrlListState } from "@shared/filters/url-list-state";
import { DateRange } from "@shared/utils/date-range.util";
import { tableSortOrder } from "@shared/utils/list-sort.util";
import { USER_LIST_CONFIG, USER_ROLES, UserListFilters } from "./user-list.filters";

type UserListState = ListState<UserListFilters>;
type FilterKey = keyof UserListFilters;

@Component({
  selector: "app-user-list",
  standalone: true,
  imports: [
    ExportButtonComponent,
    CommonModule,
    RouterLink,
    FormsModule,
    TableModule,
    ButtonModule,
    InputTextModule,
    TagModule,
    TooltipModule,
    ConfirmDialogModule,
    ToastModule,
    DatePipe,
    TableFilterComponent,
    TableActionsComponent,
    ActiveFiltersComponent,
    PeriodFilterComponent,
  ],
  providers: [ConfirmationService, MessageService],
  styles: [`
    .resend {
      justify-content: center;
    }

    .resend-label {
      display: none;
    }

    @media (max-width: 600px) {
      .resend.action-btn {
        width: 100%;
        min-height: 44px;
        min-width: 44px;
        gap: 8px;
      }

      .resend-label {
        display: inline;
      }

      :host ::ng-deep app-table-actions .actions-container {
        flex-wrap: wrap;
      }
    }
  `],
  templateUrl: "./user-list.component.html",
})
export class UserListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...state.filters, sort: state.sort };
    const columns: CsvColumn<User>[] = [
      { header: "Nome", value: row => row.name },
      { header: "E-mail", value: row => row.email },
      { header: "Perfil", value: row => roleLabel(row.role) },
      { header: "Estorno direto", value: row => row.role === "OPERADOR" ? row.canReversePayments : null },
      { header: "Status", value: row => row.active ? 'Ativo' : 'Inativo' },
      { header: "Cadastro", value: row => csvDate(row.createdAt) },
      { header: "2FA", value: row => row.twoFactorEnabled ?? false },
    ];
    return this.exportService.export("usuarios", (page, size) => this.userService.findAll({ ...query, page, size }), columns);
  };

  private readonly destroyRef = inject(DestroyRef);

  readonly permissions = inject(PermissionService);

  isOwnUser(user: User): boolean {
    return user.id === this.auth.currentUser()?.id;
  }

  private readonly auth = inject(AuthService);

  canResend(user: User): boolean {
    return !!user.active && user.id !== this.auth.currentUser()?.id;
  }

  canResetTwoFactor(user: User): boolean {
    return this.permissions.can().resetTwoFactor && !!user.twoFactorEnabled && !this.isOwnUser(user) && user.id !== undefined;
  }

  confirmResetTwoFactor(user: User): void {
    if (!this.canResetTwoFactor(user)) return;
    this.confirmationService.confirm({
      header: "Redefinir 2FA?",
      message: `Deseja redefinir a verificação em duas etapas de ${escapeHtml(user.name)}?`,
      acceptLabel: "Redefinir",
      rejectLabel: "Cancelar",
      defaultFocus: "reject",
      accept: () => this.userService.resetTwoFactor(user.id!).subscribe({
        next: () => {
          this.messageService.add({ severity: "success", detail: "Verificação em duas etapas redefinida." });
          this.refresh();
        },
        error: error => this.messageService.add({ severity: "error", detail: describeApiError(error, "Não foi possível redefinir 2FA.") }),
      }),
    });
  }

  confirmResend(user: User): void {
    if (!this.canResend(user)) return;
    this.confirmationService.confirm({
      header: "Reenviar senha temporária?",
      message: `Uma nova senha ser? enviada para ${escapeHtml(user.email)}. A anterior deixará de valer.`,
      acceptLabel: "Reenviar",
      rejectLabel: "Cancelar",
      accept: () => this.userService.resendTemporaryPassword(user.id!).subscribe({
        next: result => this.messageService.add({
          severity: result.emailSent ? "success" : "warn",
          detail: result.emailSent ? `E-mail enviado para ${user.email}.` : "O e-mail não foi enviado. Tente novamente.",
        }),
        error: () => this.messageService.add({ severity: "error", detail: "N?o foi possível reenviar o e-mail. Tente novamente." }),
      }),
    });
  }

  readonly listState = new UrlListState(USER_LIST_CONFIG);
  private readonly tableAdapter = new ListTableAdapter(
    this.listState,
    USER_LIST_CONFIG.sortable,
  );
  private readonly reloadRequests = new Subject<void>();

  users = signal<User[]>([]);
  loading = signal(false);
  totalRecords = signal(0);

  readonly state = this.listState.state;
  readonly filters = computed(() => this.state().filters);
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));

  readonly roleOptions: { label: string; value: UserRole | null }[] = [
    { label: "Todos os perfis", value: null },
    ...USER_ROLES.map((role) => ({ label: USER_ROLE_LABELS[role], value: role as UserRole | null })),
  ];

  readonly chips = computed<ActiveFilterChip<FilterKey>[]>(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("search", "Busca", filters.search),
      valueChip(
        "active",
        "Status",
        filters.active === null ? null : filters.active ? "Ativo" : "Inativo",
      ),
      valueChip("role", "Perfil", filters.role && USER_ROLE_LABELS[filters.role]),
      periodChip(
        "Cadastro",
        { from: filters.createdFrom, to: filters.createdTo },
        "createdFrom",
        "createdTo",
      ),
    ]);
  });

  readonly advancedFilterCount = computed(
    () => this.chips().filter((chip) => chip.keys.includes("createdFrom")).length,
  );

  constructor(
    private userService: UserService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
  ) {}

  ngOnInit(): void {
    merge(
      this.listState.changes.pipe(tap(() => this.tableAdapter.stateApplied())),
      this.reloadRequests.pipe(map(() => this.state())),
    )
      .pipe(
        switchMap((state) => this.fetchUsers(state)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.showPage(response));
  }

  ngAfterViewChecked(): void {
    this.tableAdapter.viewChecked();
  }

  private fetchUsers(state: UserListState): Observable<Page<User> | null> {
    this.loading.set(true);
    return this.userService
      .findAll({ ...state.filters, page: state.page, size: state.size, sort: state.sort })
      .pipe(
        catchError(() => {
          this.loading.set(false);
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: "Não foi possível carregar os usuários",
          });
          return of(null);
        }),
      );
  }

  private showPage(response: Page<User> | null): void {
    if (!response) return;
    this.users.set(response.content);
    this.totalRecords.set(response.totalElements);
    this.loading.set(false);
    const beyondLastPage = response.content.length === 0 && this.state().page > 0;
    if (beyondLastPage) this.listState.goToPage(Math.max(response.totalPages - 1, 0));
  }

  onTableLazyLoad(event: TableLazyLoadEvent): void {
    this.tableAdapter.handle(event);
  }

  onFilter(filter: FilterState<boolean, UserRole>): void {
    this.listState.patch({
      search: filter.search.trim() || null,
      active: filter.active,
      role: filter.secondary ?? null,
    });
  }

  onCreatedPeriodChange(range: DateRange): void {
    this.listState.patch({ createdFrom: range.from, createdTo: range.to });
  }

  removeChip(chip: ActiveFilterChip): void {
    this.listState.clear(chip.keys as FilterKey[]);
  }

  clearFilters(preserveSearch = false): void {
    const keys = (Object.keys(this.filters()) as FilterKey[]).filter((key) => key !== "search");
    this.listState.clear(preserveSearch ? keys : undefined);
  }

  refresh(): void {
    this.reloadRequests.next();
  }

  getRoleSeverity(role: string): Severity {
    return roleSeverity(role);
  }

  getRoleLabel(role: string): string {
    return roleLabel(role);
  }

  confirmDelete(user: User): void {
    if (!this.permissions.can().manageUsers || this.isOwnUser(user) || user.id === undefined) return;
    this.confirmationService.confirm({
      header: "Excluir usuário?",
      message: `Esta ação é permanente e não pode ser desfeita. ${escapeHtml(user.name)} será removido. Se houver histórico, prefira desativar.`,
      icon: "pi pi-exclamation-triangle",
      rejectLabel: "Cancelar",
      acceptLabel: "Excluir",
      defaultFocus: "reject",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-danger",
      accept: () => this.deleteUser(user.id!),
    });
  }

  private deleteUser(id: number): void {
    this.userService.delete(id).subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "Usuário excluído com sucesso.",
        });
        this.refresh();
      },
      error: (error: HttpErrorResponse) => {
        const conflict = error.status === 409;
        const knownError = conflict || error.status === 400 || error.status === 404;
        this.messageService.add({
          severity: conflict ? "warn" : "error",
          summary: conflict ? "Atenção" : "Erro",
          detail: (knownError && error.error?.message) || "Não foi possível excluir o usuário",
        });
      },
    });
  }

  confirmToggleStatus(user: User): void {
    const action = user.active ? "desativar" : "ativar";
    this.confirmationService.confirm({
      message: `Deseja realmente ${action} o usuário "${escapeHtml(user.name)}"?`,
      header: "Confirmar",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: `Sim, ${action}`,
      rejectLabel: "Cancelar",
      rejectButtonStyleClass: "p-button-text p-button-secondary",
      acceptButtonStyleClass: "p-button-primary mx-2",
      accept: () => this.toggleStatus(user),
    });
  }

  toggleStatus(user: User): void {
    this.userService.toggleStatus(user.id!).subscribe({
      next: () => {
        const action = user.active ? "desativado" : "ativado";
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: `Usuário ${action} com sucesso`,
        });
        this.refresh();
      },
      error: (err) => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: err.error?.message || "Não foi possível alterar o status do usuário",
        });
      },
    });
  }
}
