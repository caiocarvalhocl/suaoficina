import { Component, Input, Output, EventEmitter, OnChanges } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Observable } from "rxjs";
import {
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
} from "primeng/autocomplete";
import { EntityOption } from "../../filters/entity-selection";
import { RemoteLookup } from "../../utils/remote-lookup";

@Component({
  selector: "app-entity-filter",
  standalone: true,
  imports: [FormsModule, AutoCompleteModule],
  templateUrl: "./entity-filter.component.html",
  styleUrls: ["./entity-filter.component.scss"],
})
export class EntityFilterComponent<T = unknown> implements OnChanges {
  @Input({ required: true }) label = "";
  @Input({ required: true }) inputId = "";
  @Input() placeholder = "Buscar...";
  @Input() disabled = false;
  @Input() selected: EntityOption<T> | null = null;
  @Input({ required: true }) search!: (term: string) => Observable<EntityOption<T>[]>;

  @Output() selectedChange = new EventEmitter<EntityOption<T> | null>();

  value: EntityOption<T> | null = null;

  readonly lookup = new RemoteLookup<EntityOption<T>>((term) => this.search(term));

  ngOnChanges(): void {
    this.value = this.selected;
  }

  onComplete(event: Pick<AutoCompleteCompleteEvent, "query">): void {
    this.lookup.search(event.query);
  }

  onValueChange(value: EntityOption<T> | string | null): void {
    if (typeof value === "string") return;
    this.value = value;
    if ((value?.id ?? null) !== (this.selected?.id ?? null)) {
      this.selectedChange.emit(value);
    }
  }
}
