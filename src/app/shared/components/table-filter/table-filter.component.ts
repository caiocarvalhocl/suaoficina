import {
  Component,
  ContentChild,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  TemplateRef,
  ViewChild,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { InputTextModule } from "primeng/inputtext";
import { DropdownModule } from "primeng/dropdown";
import { ButtonModule } from "primeng/button";
import { OverlayPanelModule } from "primeng/overlaypanel";
import {
  Subject,
  Subscription,
  debounceTime,
  filter,
} from "rxjs";

import { FilterPanelComponent } from "../filter-panel/filter-panel.component";

let nextPanelId = 0;

export interface FilterState<T = boolean, S = string> {
  search: string;
  active: T | null;
  secondary?: S | null;
}

export interface FilterOption<V> {
  label: string;
  value: V | null;
}

@Component({
  selector: "app-table-filter",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    InputTextModule,
    DropdownModule,
    ButtonModule,
    OverlayPanelModule,
    FilterPanelComponent,
  ],
  templateUrl: "./table-filter.component.html",
  styleUrls: ["./table-filter.component.scss"],
})
export class TableFilterComponent<T = boolean, S = string> implements OnChanges, OnDestroy, OnInit {
  @Input() placeholder = "Pesquisar...";
  @Input() showStatus = true;
  @Input() showSearch = true;
  @Input() advancedCount: number | null = null;

  @Output() clearAll = new EventEmitter<void>();

  @ContentChild("situationFilters") situationFilters?: TemplateRef<unknown>;
  @ContentChild("entityFilters") entityFilters?: TemplateRef<unknown>;
  @ContentChild("dateFilters") dateFilters?: TemplateRef<unknown>;
  @ViewChild("funnel") funnel?: ElementRef<HTMLButtonElement>;

  readonly panelId = `filter-panel-${nextPanelId++}`;
  expanded = false;

  @Input() secondaryLabel = "Filtro";
  @Input() secondaryOptions: FilterOption<S>[] = [];

  @Input() searchValue: string | null = null;
  @Input() statusValue: T | null = null;
  @Input() secondaryValue: S | null = null;

  @Output() filterChange = new EventEmitter<FilterState<T, S>>();

  searchTerm = "";
  selectedStatus: T | null = null;
  selectedSecondary: S | null = null;

  @Input() statusOptions: { label: string; value: T | null }[] = [
    { label: "Todos os Status", value: null },
    { label: "Ativos", value: true as T },
    { label: "Inativos", value: false as T },
  ];

  private searchSubject = new Subject<string>();
  private searchSubscription: Subscription;
  private lastEmittedSearch = "";

  constructor() {
    this.searchSubscription = this.searchSubject
      .pipe(
        debounceTime(500),
        filter((term) => term !== this.lastEmittedSearch),
      )
      .subscribe(() => {
        this.emitFilter();
      });
  }

  ngOnInit(): void {
    this.expanded = this.advancedCount !== null && this.activeFilterCount > 0;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["searchValue"] && this.searchValue !== null) {
      this.applyExternalSearch(this.searchValue);
    }
    if (changes["statusValue"]) this.selectedStatus = this.statusValue;
    if (changes["secondaryValue"]) this.selectedSecondary = this.secondaryValue;
  }

  onSearchChange(term: string): void {
    this.searchSubject.next(term);
  }

  get hasSecondary(): boolean {
    return this.secondaryOptions.length > 0;
  }

  get activeFilterCount(): number {
    return (
      (this.selectedStatus !== null ? 1 : 0) +
      (this.hasSecondary && this.selectedSecondary !== null ? 1 : 0) +
      (this.advancedCount ?? 0)
    );
  }

  get filterLabel(): string {
    const count = this.activeFilterCount;
    return count > 0 ? `Filtros (${count} ativo${count > 1 ? "s" : ""})` : "Filtros";
  }

  closePanel(): void {
    this.expanded = false;
    this.funnel?.nativeElement.focus();
  }

  clearFilters(): void {
    this.selectedStatus = null;
    this.selectedSecondary = null;
    this.emitFilter();
  }

  private applyExternalSearch(term: string): void {
    if (term === this.lastEmittedSearch) return;
    this.searchTerm = term;
    this.lastEmittedSearch = term;
  }

  emitFilter(): void {
    this.lastEmittedSearch = this.searchTerm;
    const state: FilterState<T, S> = {
      search: this.searchTerm,
      active: this.selectedStatus,
    };
    this.filterChange.emit(
      this.hasSecondary
        ? { ...state, secondary: this.selectedSecondary }
        : state,
    );
  }

  ngOnDestroy(): void {
    this.searchSubscription.unsubscribe();
  }
}
