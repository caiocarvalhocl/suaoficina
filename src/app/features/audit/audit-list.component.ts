import { ExportService } from "@core/services/export.service";
import { ExportButtonComponent } from "@shared/components/export-button/export-button.component";
import { CsvColumn, csvDate } from "@shared/utils/csv-export.util";
import { AfterViewChecked, Component, DestroyRef, OnInit, computed, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { TableModule, TableLazyLoadEvent } from "primeng/table";
import { DropdownModule } from "primeng/dropdown";
import { ButtonModule } from "primeng/button";
import { catchError, map, of, switchMap, tap } from "rxjs";
import { AuditEvent, AuditService } from "@core/services/audit.service";
import { User, UserService } from "@core/services/user.service";
import { TableFilterComponent } from "@shared/components/table-filter/table-filter.component";
import { PeriodFilterComponent } from "@shared/components/period-filter/period-filter.component";
import { ActiveFiltersComponent } from "@shared/components/active-filters/active-filters.component";
import { EntityFilterComponent } from "@shared/components/entity-filter/entity-filter.component";
import { EntitySelection, EntityOption } from "@shared/filters/entity-selection";
import { dateField, idField, textField } from "@shared/filters/filter-fields";
import { UrlListState } from "@shared/filters/url-list-state";
import { ListTableAdapter } from "@shared/filters/list-table-adapter";
import { ActiveFilterChip, periodChip, presentChips, valueChip } from "@shared/filters/filter-chips";
import { DateRange, isRangeInverted } from "@shared/utils/date-range.util";
import { tableSortOrder } from "@shared/utils/list-sort.util";
import { auditEventLabel } from "@shared/utils/audit-event.util";

const schema = { event: textField(), actorId: idField(), from: dateField(), to: dateField() };
type FilterKey = keyof typeof schema;

@Component({
  selector: "app-audit-list",
  standalone: true,
  imports: [ExportButtonComponent, CommonModule, FormsModule, TableModule, DropdownModule, ButtonModule, TableFilterComponent, PeriodFilterComponent, ActiveFiltersComponent, EntityFilterComponent],
  templateUrl: "./audit-list.component.html",
})
export class AuditListComponent implements OnInit, AfterViewChecked {
  private readonly exportService = inject(ExportService);
  readonly exportCsv = () => {
    const state = this.state();
    const query = { ...state.filters, sort: state.sort };
    const columns: CsvColumn<AuditEvent>[] = [
      { header: "Data/hora", value: row => csvDate(row.occurredAt) },
      { header: "Evento", value: row => this.label(row.event) },
      { header: "Usuário", value: row => row.actorName ?? (row.actorId ? '' : 'Sistema') },
      { header: "IP", value: row => row.ip },
      { header: "Detalhes", value: row => row.details },
    ];
    return this.exportService.export("auditoria", (page, size) => this.audit.list({ ...query, page, size }), columns);
  };

  private readonly audit = inject(AuditService);
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  readonly listState = new UrlListState({
    schema,
    sortable: ["occurredAt"],
    defaultSort: { field: "occurredAt", direction: "desc" },
    normalize: filters => isRangeInverted(filters) ? { ...filters, from: null, to: null } : filters,
  });
  private readonly adapter = new ListTableAdapter(this.listState, ["occurredAt"]);
  readonly state = this.listState.state;
  readonly filters = computed(() => this.state().filters);
  readonly first = computed(() => this.state().page * this.state().size);
  readonly sortOrder = computed(() => tableSortOrder(this.state().sort));
  readonly events = signal<AuditEvent[]>([]);
  readonly types = signal<string[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly typesError = signal(false);
  readonly label = auditEventLabel;
  readonly options = computed(() => [{ label: "Todos os eventos", value: null }, ...this.types().map(value => ({ label: this.label(value), value }))]);
  readonly actor = new EntitySelection<User>({ fetchById: id => this.users.findById(id), labelOf: user => user.name });
  readonly searchActors = (search: string) => this.users.findAll({ search, size: 20 }).pipe(map(page => page.content.map(user => this.actor.toOption(user))));
  readonly chips = computed(() => {
    const filters = this.filters();
    return presentChips<FilterKey>([
      valueChip("event", "Evento", filters.event && this.label(filters.event)),
      valueChip("actorId", "Usuário", filters.actorId ? this.actor.label() : null),
      periodChip("Período", filters, "from", "to"),
    ]);
  });

  ngOnInit(): void {
    this.audit.types().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: types => this.types.set(types), error: () => this.typesError.set(true) });
    this.listState.changes.pipe(
      tap(state => {
        this.adapter.stateApplied();
        this.actor.sync(state.filters.actorId);
        this.loading.set(true);
        this.error.set(false);
      }),
      switchMap(state => this.audit.list({ ...state.filters, page: state.page, size: state.size, sort: state.sort }).pipe(
        catchError(() => {
          this.error.set(true);
          return of(null);
        }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(page => {
      this.events.set(page?.content ?? []);
      this.total.set(page?.totalElements ?? 0);
      this.loading.set(false);
    });
  }

  ngAfterViewChecked(): void {
    this.adapter.viewChecked();
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    this.adapter.handle(event);
  }

  selectActor(option: EntityOption<User> | null): void {
    this.actor.choose(option);
    this.listState.patch({ actorId: option?.id ?? null });
  }

  selectPeriod(range: DateRange): void {
    this.listState.patch({ from: range.from, to: range.to });
  }

  removeChip(chip: ActiveFilterChip): void {
    this.listState.clear(chip.keys as FilterKey[]);
  }
}
